// The signed-in session, rebuilt by services/auth.js from verified token claims.
// Roles: admin (estate administrator) · staff (estate officials: treasurer, security, secretary…)
//        avenue_admin (one avenue, claim `avenue`) · resident (serial-number sign-in, claims avenue/hh/serial)
// UI checks here are conveniences only: Security Rules and the Worker enforce access.
export const session = {
  user: null, uid: '', name: '', email: '', role: '', avenue: '', hh: '', serial: '',
  member: null, resident: null, profile: null,
  // A team member who entered their password but not yet their verification code: no role until then.
  mfaPending: false, pendingRole: '',
  // An estate leader (a resident with a position) working in their office portal: the office id.
  acting: '',
};

export const signedIn = () => Boolean(session.user);
export const isAdmin = () => session.role === 'admin';
export const isEstateStaff = () => session.role === 'admin' || session.role === 'staff' || Boolean(session.acting);
/** Anyone who works in the admin console (estate team or an avenue admin). */
export const isStaff = () => isEstateStaff() || session.role === 'avenue_admin';
export const isAvenueAdmin = () => session.role === 'avenue_admin';
export const isResident = () => session.role === 'resident';
export const isGateman = () => session.role === 'gateman';
/** The avenue an avenue admin is limited to ('' = the whole estate). */
export const scopeAvenue = () => (isAvenueAdmin() ? session.avenue : '');
export const homeFor = () => (isStaff() ? '/admin' : isResident() ? '/portal' : isGateman() ? '/gate' : '/');
/** Chat identity: residents and staff both chat under their Firebase uid. */
export const chatId = () => session.uid;

export function resetSession() {
  Object.assign(session, { user: null, uid: '', name: '', email: '', role: '', avenue: '', hh: '', serial: '', member: null, resident: null, profile: null, mfaPending: false, pendingRole: '', acting: '' });
}

/** Positions this resident holds (Console → Leaders). */
export const positions = () => (Array.isArray(session.resident?.positions) ? session.resident.positions : []);
