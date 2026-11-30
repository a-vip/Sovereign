export async function onRequestPost(context) {
  const CORS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*"
  };

  try {
    const { request, env } = context;

    let body;
    try {
      body = await request.json();
    } catch (e) {
      return new Response(JSON.stringify({ error: "Invalid request payload. Expected JSON body." }), {
        status: 400, headers: CORS
      });
    }

    let { email, name, plan, tier, period, extraSeats = 0, paymentIntentId, licenseKey } = body;

    let resolvedTier = String(tier || plan || 'pro').toLowerCase().includes('team') ? 'team' : 'pro';
    let resolvedPeriod = String(period || (plan === 'yearly' ? 'yearly' : 'monthly')).toLowerCase().includes('year')
      ? 'yearly'
      : 'monthly';
    let resolvedExtraSeats = resolvedTier === 'team' ? Math.max(0, parseInt(extraSeats, 10) || 0) : 0;
    let resolvedSeats = resolvedTier === 'team' ? 5 + resolvedExtraSeats : 1;

    let verifiedAmount =
      resolvedTier === 'team'
        ? (resolvedPeriod === 'yearly' ? 123600 + resolvedExtraSeats * 24000 : 12900 + resolvedExtraSeats * 2500)
        : (resolvedPeriod === 'yearly' ? 27600 : 2900);
    let verifiedWithStripe = false;

    if (env.STRIPE_SECRET_KEY) {
      if (!paymentIntentId || !String(paymentIntentId).startsWith('pi_')) {
        return new Response(JSON.stringify({
          error: "Missing or invalid Stripe payment_intent ID. Purchase cannot be provisioned without a verified payment.",
          code: "PAYMENT_UNVERIFIED"
        }), { status: 402, headers: CORS });
      }

      const piRes = await fetch(
        `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(paymentIntentId)}?expand[]=latest_charge`,
        {
          method: "GET",
          headers: { "Authorization": `Bearer ${env.STRIPE_SECRET_KEY}` }
        }
      );

      if (!piRes.ok) {
        return new Response(JSON.stringify({
          error: "Unable to verify payment intent with Stripe.",
          code: "STRIPE_LOOKUP_FAILED"
        }), { status: 402, headers: CORS });
      }

      const piData = await piRes.json();
      if (piData.status !== 'succeeded') {
        return new Response(JSON.stringify({
          error: `Payment has not succeeded (status: ${piData.status}).`,
          code: "PAYMENT_NOT_SUCCEEDED"
        }), { status: 402, headers: CORS });
      }

      verifiedWithStripe = true;
      verifiedAmount = piData.amount_received || piData.amount || verifiedAmount;

      // Trust authoritative Stripe PaymentIntent metadata
      if (piData.metadata?.tier === 'team' || piData.metadata?.tier === 'pro') {
        resolvedTier = piData.metadata.tier;
      } else if (verifiedAmount >= 12900 && verifiedAmount !== 27600) {
        resolvedTier = 'team';
      }
      if (piData.metadata?.period === 'yearly' || piData.metadata?.period === 'monthly') {
        resolvedPeriod = piData.metadata.period;
      } else if (verifiedAmount >= 27600) {
        resolvedPeriod = 'yearly';
      }
      if (piData.metadata?.extraSeats) {
        resolvedExtraSeats = Math.max(0, parseInt(piData.metadata.extraSeats, 10) || 0);
      }
      if (piData.metadata?.totalSeats) {
        resolvedSeats = Math.max(1, parseInt(piData.metadata.totalSeats, 10) || (resolvedTier === 'team' ? 5 : 1));
      } else {
        resolvedSeats = resolvedTier === 'team' ? 5 + resolvedExtraSeats : 1;
      }

      const stripeEmail = piData.receipt_email || piData.latest_charge?.billing_details?.email || '';
      const stripeName = piData.latest_charge?.billing_details?.name || '';
      if (!email || !email.includes('@')) email = stripeEmail;
      if (!name || name === 'Valued Subscriber') name = stripeName || name;
    }

    if (!email || !email.includes('@')) {
      return new Response(JSON.stringify({ error: "Missing valid subscriber email." }), {
        status: 400, headers: CORS
      });
    }

    // Provision license key (and auto-provision Team Workspace when tier === 'team') on app.sovdash.com
    let provisionedKey = licenseKey || null;
    let workspaceId = null;
    try {
      const provRes = await fetch("https://app.sovdash.com/api/billing/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          name: name || 'Valued Subscriber',
          plan: resolvedTier,
          billingPeriod: resolvedPeriod,
          extraSeats: resolvedExtraSeats,
          seatLimit: resolvedSeats,
          amount: verifiedAmount,
          paymentIntentId: paymentIntentId || provisionedKey,
          licenseKey: provisionedKey
        })
      });
      if (provRes.ok) {
        const provData = await provRes.json();
        if (provData.licenseKey) provisionedKey = provData.licenseKey;
        if (provData.workspaceId) workspaceId = provData.workspaceId;
      }
    } catch (e) {
      console.warn("Cross-origin license provisioning warning:", e.message);
    }

    const db = env.DB;
    if (db) {
      await db.prepare(`
        INSERT INTO purchases (email, name, plan, amount, stripe_payment_intent_id, status)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(
        email,
        name || 'Valued Subscriber',
        `${resolvedTier}_${resolvedPeriod}`,
        verifiedAmount,
        paymentIntentId || provisionedKey || null,
        'completed'
      ).run();
    }

    return new Response(JSON.stringify({
      success: true,
      verifiedWithStripe,
      email,
      name: name || 'Valued Subscriber',
      tier: resolvedTier,
      period: resolvedPeriod,
      seatLimit: resolvedSeats,
      plan: `${resolvedTier}_${resolvedPeriod}`,
      licenseKey: provisionedKey,
      workspaceId,
      source: db ? "D1_AND_NEON_POSTGRES" : "NEON_POSTGRES_PROVISIONED"
    }), { status: 200, headers: CORS });

  } catch (err) {
    return new Response(JSON.stringify({
      error: err.message,
      code: "DATABASE_EXECUTION_ERROR"
    }), { status: 500, headers: CORS });
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400"
    }
  });
}
