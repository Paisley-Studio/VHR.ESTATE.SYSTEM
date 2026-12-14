// Avenue chat (estate officials see every avenue group; avenue admins their own avenue's group).
import { mountChat } from '../components/chat.js';

export default async function chat({ el, params }) {
  return mountChat(el, { cid: params.id || '', base: '/admin/chat' });
}
