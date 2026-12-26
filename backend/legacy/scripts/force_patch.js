const fs = require('fs');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error('SUPABASE_URL and SUPABASE_KEY (or SUPABASE_ANON_KEY) environment variables are required.');
}

async function run() {
  const options = {
    method: 'PATCH',
    headers: {
      'apikey': SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation'
    },
    body: JSON.stringify({ delay_minutes: 0 })
  };
  const res = await fetch(`${SUPABASE_URL}/rest/v1/attendance?date=eq.2026-06-09`, options);
  if (!res.ok) {
    console.error("ERROR:", await res.text());
  } else {
    console.log("SUCCESS:", await res.json());
  }
}

run().catch(console.error);
