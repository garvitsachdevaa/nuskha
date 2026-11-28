// Real telephony registration (Abhinav, A8). Imported once from ../index.ts.
// TELEPHONY_PROVIDER=auto uses Twilio only if TWILIO_AUTH_TOKEN is set; otherwise the phone simulator.
// Exotel is not implemented yet (its webhook model differs); EXOTEL_* stay unused.
import { registerTelephony } from '../factory';
import { twilioTelephony } from './twilio';

registerTelephony('twilio', () => twilioTelephony);
