// Text messages that the console shows a preview of before the Worker sends them (shared by both).

/** The onboarding activation message: the serial number and where to activate and sign in. */
export const onboardingSms = (origin, name, serial) => `Vigilance Homes: Karibu ${String(name).split(' ')[0]}! Your resident portal is ready. Your serial number is ${serial}. Activate your account and sign in at ${origin}/signin with this serial number and this phone number. Do not share it.`;
