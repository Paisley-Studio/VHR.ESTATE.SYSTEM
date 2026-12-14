// Firebase web configuration for Vigilance Homes Residency (project vigilance-homes).
//
// These values identify the project and are safe to ship to browsers; access is controlled by
// Authentication, Firestore Security Rules and the Worker. Service-account keys NEVER go here.
export const firebaseConfig = {
  apiKey: 'AIzaSyDERVdaDEKE5WirSVmgV9yeOa_ILBy2T-A',
  authDomain: 'vigilance-homes.firebaseapp.com',
  projectId: 'vigilance-homes',
  storageBucket: 'vigilance-homes.firebasestorage.app',
  messagingSenderId: '217731717172',
  appId: '1:217731717172:web:3d1d9be66f80e15f8c9261',
  measurementId: 'G-Y1L2Z7V009',
};

// Local development (localhost / 127.0.0.1) can use the Firebase Emulator Suite so testing never
// touches live data. Set `enabled: true` and run `npm run emulators` to use them.
export const emulators = {
  enabled: false,
  projectId: 'demo-vhr',
  auth: 'http://127.0.0.1:9301',
  firestore: ['127.0.0.1', 8182],
};
