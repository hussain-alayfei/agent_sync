# 3. The phone number

## How the demo calls today

The demo uses a **Twilio** number imported into ElevenLabs. ElevenLabs places the call through Twilio and runs the whole conversation; the backend only sends one API request.

Set up a Twilio line like this:

1. Twilio: upgrade from trial (trial accounts cannot buy numbers or call unverified numbers), buy a voice-capable number, and in **Voice → Settings → Geo permissions** allow calls to Saudi Arabia.
2. ElevenLabs: **Agents → Phone numbers → Import → Twilio**, with the number, the Twilio Account SID and Auth Token, and a label.
3. Copy the new `phone_number_id` into `NEWSROOM_PHONE_NUMBER_ID`. The line does not need an assigned agent for outbound calls: the agent is chosen per call.

Limits seen with Twilio to Saudi mobiles:
- The caller ID the editor sees is not guaranteed: in earlier tests it showed changing Saudi 057 numbers instead of the Twilio number.
- About 1 call in 16 connects with no audio in either direction (file 05).
- Cost: Twilio's per-minute rate to Saudi mobiles (≈ $0.31 a started minute in earlier tests) plus ElevenLabs credits.

## Moving to an official Saudi number (no Twilio)

The manager's target is an official Saudi number. A full sourced study exists in Hussain's `call_agent` project (*Saudi number voice agent plan*). The short version:

**Route:** a geographic number (9200 or 800 later if wanted) on a **SIP trunk from a licensed operator** (stc, Mobily, Zain, Salam or GO) → a **session border controller (SBC) the company runs inside the Kingdom** → ElevenLabs over TLS with encrypted media (SRTP). Callbacks go out through the same trunk and show the same number.

Why an SBC: Saudi operators deliver SIP trunks over a private access link into customer equipment, while ElevenLabs accepts only public SIP over TCP 5060 or TLS 5061 and refuses SIP registration.

**ElevenLabs side** (documented):
- Import the number as provider `sip_trunk`, in E.164 form (+966…), and assign the agent for inbound calls.
- Inbound: the SBC sends calls to `sip.rtc.elevenlabs.io` (TCP or TLS), digest authentication, `allowed_addresses` limited to the SBC.
- Outbound: set the SBC's address, transport TLS, credentials, codecs (A-law / μ-law), then call `POST /v1/convai/sip-trunk/outbound-call` instead of the Twilio endpoint. Nothing else in the backend changes.
- SIP traces per call: `GET /v1/convai/conversations/{id}/sip-messages`.

**Gates to clear first:**
1. **Written answers from the operators.** stc's published business terms forbid overseas virtual call centres and require CST registration inside the Kingdom; ask each operator in writing whether the trunk may reach a platform hosted abroad.
2. **Data residency.** ElevenLabs has no Middle East region; call audio is processed outside the Kingdom (US by default, EU on Enterprise). Fine for news approvals; patient or personal data needs a Saudi lawyer's view.
3. **Documents** for the operator: commercial registration, national address, authorisation letter.

**Alternatives:**

| Route | Verdict |
|---|---|
| Saudi CPaaS (Unifonic, Cequens) with direct SIP | Ask in parallel: could remove the need to run an SBC |
| International reseller of Saudi numbers | Staff prototype only |
| Forwarding an existing 05 mobile | Temporary bridge only; outbound would not show that number |
| GSM gateway / SIM box | Not allowed |

**Acceptance:** a caller on each Saudi network reaches the agent on the official number, a callback shows that same number, and the logs show no Twilio element.
