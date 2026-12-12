import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://szftfjarnkvftbbhuaef.supabase.co';
const supabaseKey = 'sb_publishable_Hgfpk7B7xyYhdDmJCG_-xA_1jvUcH57';

export const supabase = createClient(supabaseUrl, supabaseKey);
