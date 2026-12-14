// Image / document fields in forms: "Choose" opens the file picker and uploads to the estate's file
// store, returning the file's address (form.js calls these).
import { uploadFile, pickFiles } from '../services/files.js';
import { toast, toastError } from './toast.js';

export async function pickImage(kind = 'document') {
  const [file] = await pickFiles({ accept: 'image/*' });
  if (!file) return '';
  try { toast('Uploading photo…', 'info'); const r = await uploadFile(file, kind); return r.url; } catch (e) { toastError(e); return ''; }
}

export async function pickFile() {
  const [file] = await pickFiles({ accept: 'application/pdf,image/*,.doc,.docx,.xls,.xlsx' });
  if (!file) return '';
  try { toast('Uploading document…', 'info'); const r = await uploadFile(file, 'document'); return r.url; } catch (e) { toastError(e); return ''; }
}
