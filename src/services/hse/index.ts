import { supabase } from '../supabaseClient';
import { createHSERepository } from './repository';
import { createHSEChecklistRepository } from './checklistRepository';

export { createHSERepository } from './repository';
export const hseRepository = createHSERepository(supabase);
export { createHSEChecklistRepository } from './checklistRepository';
export type { HSEChecklistRepository } from './checklistRepository';
export const hseChecklistRepository = createHSEChecklistRepository(supabase);
