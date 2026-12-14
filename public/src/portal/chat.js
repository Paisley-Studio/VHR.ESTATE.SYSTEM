// Avenue chat (residents).
import { mountChat } from '../components/chat.js';

export default async function chat({ el, params }) {
  return mountChat(el, { cid: params.id || '', base: '/portal/chat' });
}
