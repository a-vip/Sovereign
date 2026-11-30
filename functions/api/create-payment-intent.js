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
      return new Response(JSON.stringify({
        error: "Invalid request payload. Expected JSON body."
      }), { status: 400, headers: CORS });
    }

    // Support both new { tier: 'pro' | 'team', period: 'monthly' | 'yearly', extraSeats }
    // and legacy { plan: 'monthly' | 'yearly' }
    const rawTier = String(body.tier || body.plan || 'pro').toLowerCase();
    const tier = rawTier.includes('team') || rawTier.includes('api') ? 'team' : 'pro';
    const rawPeriod = String(body.period || (rawTier === 'yearly' ? 'yearly' : 'monthly')).toLowerCase();
    const isYearly = rawPeriod.includes('year') || rawPeriod.includes('annual');
    const period = isYearly ? 'yearly' : 'monthly';
    const extraSeats = tier === 'team' ? Math.min(Math.max(parseInt(body.extraSeats, 10) || 0, 0), 50) : 0;
    const totalSeats = tier === 'team' ? 5 + extraSeats : 1;

    // Server-authoritative pricing in cents
    let amount;
    let description;
    if (tier === 'team') {
      const baseCents = isYearly ? 123600 : 12900; // $1,236/yr ($103/mo) or $129/mo
      const seatAddonCents = extraSeats * (isYearly ? 24000 : 2500); // $20/mo ($240/yr) or $25/mo
      amount = baseCents + seatAddonCents;
      description = `Sovereign Team & API (${totalSeats} seats) - ${isYearly ? 'Annual Access' : 'Monthly Access'}`;
    } else {
      amount = isYearly ? 27600 : 2900; // $276/yr ($23/mo) or $29/mo
      description = `Sovereign Pro Analyst (1 Solo Seat) - ${isYearly ? 'Annual Access' : 'Monthly Access'}`;
    }

    const stripeSecretKey = env.STRIPE_SECRET_KEY;

    if (!stripeSecretKey) {
      return new Response(JSON.stringify({
        error: "Stripe Secret Key is not configured in Cloudflare Pages dashboard environment variables.",
        code: "STRIPE_SECRET_MISSING",
        computed: { tier, period, totalSeats, amount }
      }), { status: 200, headers: CORS });
    }

    const response = await fetch("https://api.stripe.com/v1/payment_intents", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${stripeSecretKey}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        amount: amount.toString(),
        currency: "usd",
        "automatic_payment_methods[enabled]": "true",
        description,
        "metadata[tier]": tier,
        "metadata[period]": period,
        "metadata[extraSeats]": String(extraSeats),
        "metadata[totalSeats]": String(totalSeats)
      })
    });

    const data = await response.json();

    if (data.error) {
      return new Response(JSON.stringify({
        error: data.error.message,
        code: "STRIPE_API_ERROR"
      }), { status: 400, headers: CORS });
    }

    return new Response(JSON.stringify({
      clientSecret: data.client_secret,
      tier,
      period,
      totalSeats,
      amount
    }), { status: 200, headers: CORS });

  } catch (err) {
    return new Response(JSON.stringify({
      error: err.message,
      code: "EDGE_EXECUTION_ERROR"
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
