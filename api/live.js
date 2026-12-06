// api/live.js - 30-Second Vercel Edge CDN Cache
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://djudjnrvlkbosvluksbe.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_TMnqiHGnZH1l6WIZ8uZ0BQ_zRbOK0_u';

async function fetchTable(path) {
  const headers = { apikey: SUPABASE_KEY };
  if (SUPABASE_KEY.startsWith('eyJ')) {
    headers['Authorization'] = `Bearer ${SUPABASE_KEY}`;
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Supabase (${res.status}): ${errText}`);
  }
  return res.json();
}

module.exports = async function handler(req, res) {
  if (!SUPABASE_KEY || SUPABASE_KEY === 'PASTE_YOUR_KEY_HERE') {
    return res.status(500).json({ error: 'api/live.js-ൽ SUPABASE_KEY നൽകിയിട്ടില്ല.' });
  }

  try {
    const [fest, teams, categories, results, schedules] = await Promise.all([
      fetchTable('fest_settings?select=*&limit=1'),
      fetchTable('teams?select=*&order=id.asc'),
      fetchTable('categories?select=*&order=id.asc'),
      fetchTable('results?select=*,items(id,name,item_type,category_id,categories(name)),participants(id,name,chest_no),teams(id,name,code,color)'),
      fetchTable('stage_schedules?select=*,items(name,item_type,categories(name))&order=id.asc')
    ]);

    // 30 സെക്കൻഡ് CDN Cache + 60 സെക്കൻഡ് പശ്ചാത്തല അപ്‌ഡേറ്റ്
    // 1,000+ പേർ ഒരേ സെക്കൻഡിൽ കയറിയാലും Supabase-ലേക്ക് 1 റിക്വസ്റ്റ് മാത്രം!
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    return res.status(200).json({
      cachedAt: new Date().toISOString(),
      fest: fest[0] || null,
      teams,
      categories,
      results,
      schedules
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
