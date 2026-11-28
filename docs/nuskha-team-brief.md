# Nuskha: Team Brief

*A voice-first, multilingual teleconsultation system for rural India. Short version for the team.*

---

## 1. The idea in one paragraph

A rural patient walks into a **Nuskha booth** at a government site, such as an Ayushman Arogya Mandir or a Jan Aushadhi Kendra. They describe their problem **in their mother tongue**. An AI agent:

- asks only the follow-up questions that matter for those symptoms;
- records vitals;
- scans old reports;
- has the patient confirm everything (on screen or read aloud).

It then sends a **highlighted summary** to the right **government doctor**, whether a specialist or a general physician. The doctor reviews, can question the AI or the patient, and dictates the advice.

The patient walks away with:
- a **printed prescription**: medicine names in English, instructions in their own language;
- a **phone call** explaining their condition and medicines in their language.

Optionally, they get **reminder and follow-up calls**. The government gets a **district-level disease map** that can flag outbreaks early.

---

## 2. What we're building (5 components)

| # | Component | Who uses it | Core job |
|---|---|---|---|
| 1 | **Booth (kiosk)** | Patient + booth operator | Voice intake, vitals, report scanning, confirmation, printing |
| 2 | **Patient app** | Smartphone users | History, medicines, reminders, book appointments |
| 3 | **Voice calls to registered mobile** | Every patient, including feature-phone users | Prescription explanation, reminders, follow-ups |
| 4 | **Doctor app** | Government doctors | Availability, patient queue, AI summary, cross-questioning, dictation, prescription |
| 5 | **Government app** | Health officials | Doctor registry, booth status, area-wise disease map and alerts |

---

## 3. The patient journey: Shubham's story

1. **Arrives at the booth.** The operator seats him. He explains his chest pain in Telugu.
2. **Safety check first.** The AI checks red flags: pain spreading to the arm or jaw, sweating, breathlessness. **If any are present, it is an emergency.** The operator is alerted, 108 is offered, and an on-call doctor is pinged immediately. Shubham does not wait in a 15-minute queue.
3. **Smart questions.** If there are no red flags, the AI asks questions based on likely causes (acidity, heart, muscle strain). It skips anything already in his history. No long forms.
4. **Vitals and reports.** BP, temperature and weight are captured. Old reports are scanned.
5. **Confirm.** A Telugu summary appears on screen, or is read aloud for patients who can't read. Shubham can stop and correct anything.
6. **Routing.** The case goes to the right available government doctor, for example a cardiologist or a general physician.
7. **Doctor reviews** the highlighted summary plus original reports. They can ask the AI questions or speak to Shubham live, since he is still at the booth. They choose async review or a video call.
8. **Doctor dictates once.** The system creates a typed prescription for the doctor to edit and sign, plus a patient-friendly explanation.
9. **Shubham gets:**
   - a printed prescription: doctor details and registration number, medicine names in English, dosage and notes in Telugu, picture icons, and a QR code;
   - a phone call in Telugu covering his condition, medicines, how to take them, any alternatives the doctor allowed, and the danger signs.
10. **Opt-in follow-up.** On the call, he chooses whether to get medicine reminders and health follow-up calls. If he isn't improving, the system tells him to revisit the booth or a doctor.
11. **App (if he has a smartphone).** He sees his history, medicines and timings, and can book his next consult.
12. **Government view.** His anonymised symptoms join the district disease map. Doctors and booths are monitored.

---

## 4. Scorecard (same format as the Aadhaar booth review)

| Factor | Score | Why |
|---|---|---|
| Problem reality | **9/10** | Rural patients lack nearby doctors and especially specialists. Travelling to a city costs days and money. |
| Voice-fit | **8/10** | Voice does the intake, confirmation, explanation, reminders and follow-ups. It's central, not decorative. |
| Originality | **6/10** | eSanjeevani already runs government teleconsultation through village health centres. Our new layers are voice-first multilingual intake, adaptive questioning, doctor-AI cross-questioning, mother-tongue outputs, follow-up calls and the disease map. |
| Regulatory feasibility | **6/10** | Doable, because a government doctor always prescribes. But telemedicine rules limit what can be prescribed in async consults (see bottlenecks). |
| Cost and sustainability | **7/10** | Booths sit inside existing government sites with existing staff, which is far better than standalone booths. |
| Scalability | **7/10** | Software scales. The doctor supply is the real limit. |
| Impact if it works | **9/10** | Specialist access without travel, safer medicine use, early outbreak detection. |
| Hackathon demo value | **8/10** | Live voice intake, doctor dictation, a printed prescription and a phone ringing in Telugu make a strong, tangible demo. |
| Build risk in 48 hours | **5/10** | Five components is a lot. Build a sharp core and mock the rest. |
| **Overall** | **7.5/10** | Much stronger than the Aadhaar booth (4.5/10). The booth is justified here because vitals and examination need a physical place, and the doctor provides the legal authority. |

**Why it scores higher than the Aadhaar booth:**
- **The booth is needed.** Vitals and report scanning can't happen on a phone.
- **It plugs into existing government infrastructure** instead of competing with it.
- **The legal authority comes from a real government doctor.**

---

## 5. Validation of the workflow notes (from `workflow-idea-and-bottlenecks.md`)

| Suggestion | Verdict | What to change |
|---|---|---|
| Doctor gives typed Rx + separate audio within 15 min; patient waits at booth | ⚠️ Keep, adjust | Make the doctor **dictate once**, and the system produces both the Rx draft and the patient explanation, which saves doctor time. Treat "15 minutes" as a target, not a promise; it depends on doctor supply. Reassign if it's missed. |
| Patient gets a call in mother tongue | ✅ Keep | Also send the same audio as SMS or WhatsApp so it can be replayed. Always end with danger signs. |
| Medicine names in English, instructions and notes in mother tongue | ✅ Keep | Add picture icons (sun/moon, tablet count) for those who can't read, plus a QR code for the pharmacist and for verification. |
| "Optional medications" if a medicine isn't found | ⚠️ Keep, restrict | Only alternatives **the doctor explicitly lists**, such as generic or Jan Aushadhi equivalents. The AI never suggests substitutes on its own. |
| Printed prescription on doctor's letterhead | ✅ Keep | Must include doctor name, qualification, **registration number**, date, and a "teleconsultation" mark, with a digital signature. |
| Doctor sees reports for only 24 hours, then they are auto-deleted | ⚠️ Change | Good privacy instinct, but **records can't be deleted**. Doctors and the platform must legally keep medical records. Expire the **doctor's access**, not the record. Use time-bound consent (like ABHA/ABDM consent), re-grant it for follow-ups, and log every access. |
| Opt-in reminder and follow-up calls | ✅ Keep | Patients choose the call times and can stop anytime. If the patient reports they aren't improving, the system conservatively says "revisit"; the AI never says "no need to see a doctor". |
| App: history, medicines, booking | ✅ Keep | Link to the patient's ABHA ID (national health ID). Smartphone users can also do teleconsults from home. |
| Free, government-run | ✅ Keep | Name the funding route in the pitch (state health mission budget). Booth staff come from existing centres. |
| Doctor marks available / unavailable | ✅ Keep | Also add a specialty, a max queue size, and auto-pause when the queue overflows. |
| Doctor cross-questions the AI in their language | ✅ Keep, add rule | The AI answers **only from data it has, citing the source** (e.g. "patient said at 10:42", "report dated 3 Jan"). If it doesn't know, it says so. |
| Unknown answers relayed to patient by phone call | ⚠️ Improve | The patient is **still at the booth**, so send the doctor's question to the booth speaker live. Use a phone call only if they've left. |
| Government app: doctor records + area-wise disease tracking | ✅ Keep | Show only anonymised, grouped data (minimum group size). Alerts go to the district surveillance officer to **verify**, never auto-declared. |
| AI lists possible causes (e.g. chest pain → gastric, cardiac, muscle) | ⚠️ Keep, restrict | Show possible causes **only to the doctor**, labelled "AI considerations, not a diagnosis". Never show them to the patient, because it causes anxiety and self-diagnosis. |
| Booths in schools and Anganwadis | ⚠️ Partly | Health centres and Jan Aushadhi Kendras are good fits. Schools raise child-safety and privacy concerns with adults coming and going. Anganwadis suit mother-and-child care. |

---

## 6. Top bottlenecks to solve

1. **Doctor supply.** Specialists are scarce. Route to a general physician first if no specialist is free, and show the expected wait honestly.
2. **Telemedicine prescribing rules.** India's Telemedicine Practice Guidelines (2020) restrict which medicines can be prescribed in a first consult that isn't a video call. Since the booth has a camera, offer **video calls for first consults** when the doctor needs to prescribe beyond basic medicines. Verify this against the current guidelines.
3. **Emergencies.** Red flags must bypass the queue every time. This is the most important safety rule.
4. **AI safety.** The AI never diagnoses or prescribes, and the doctor approves everything sent to the patient.
5. **Speech recognition in dialects and noisy rooms.** Every key detail (name, symptoms, medicine) is read back for confirmation.
6. **Privacy.** Get consent at the booth; follow India's data protection law and health-ID consent rules; keep access logs.
7. **Scope.** Five apps in a hackathon is risky. See the MVP plan below.

---

## 7. What we demo at the hackathon

| Build fully | Mock or simplify |
|---|---|
| Booth: voice intake in Telugu/Hindi, red-flag check, adaptive questions, confirmation with read-aloud, report scan + AI summary | Vitals devices (manual entry or a simulated Bluetooth feed) |
| Doctor app: queue, highlighted summary, cross-question the AI, dictate, approve and sign | Doctor registry verification |
| Output: printed bilingual prescription + outbound phone call in patient's language | Doctor's own voice (use a standard voice; doctor voice clone is a stretch goal) |
| One reminder call with spoken "taken" confirmation | Full reminder scheduling engine |
| Government dashboard: disease map with a cluster alert + doctor availability | Real national system integrations (eSanjeevani, ABHA, disease-surveillance platform) shown on the roadmap |
| Patient app: history screen only | Booking and full app |

**Demo story (3 minutes):** Shubham speaks Telugu, then the red-flag check runs, then questions and confirmation, then the doctor dictates in Hindi or English, then the printer prints, then his phone rings in Telugu, then a "day 2" reminder call plays, then the government map lights up a fever cluster.

---

## 8. Next steps

1. Assign the four roles: **booth + voice**, **doctor app + AI**, **calls + printing**, **government dashboard + pitch**.
2. Lock the two demo languages (suggest Hindi + Telugu).
3. Write the red-flag list and the question sets for 3 demo conditions: chest pain, fever, joint pain.
4. Hand `nuskha-technical-spec.md` to Claude Code to scaffold the build.

**Tech ground rules:**
- **AI provider:** OpenAI (one `OPENAI_API_KEY` powers the AI agents, report reading and fallback speech). Sarvam is the preferred voice and translation provider for Indian languages.
- **Zero-key startup:** the app starts with `docker compose up` and shows its main screen with **no `.env` and no keys**. Features that need a missing key show "key not set".
- **Never commit real keys.** `.env.example` lists every variable with placeholders; real keys go only in your local `.env`.
