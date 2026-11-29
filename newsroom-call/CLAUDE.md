# Newsroom approval call: guide for Claude Code

This folder documents one feature: **the newsroom website phones an editor and asks them to approve a story before it goes on air**, through an ElevenLabs voice agent. The website's backend places the call and reads the answer by itself; no Claude, no human operator and no chat is involved at run time.

The reference build ran on Hussain's demo newsroom (Vercel + Supabase). The owner reading this has the real newsroom platform. Your job is usually to **carry the idea into that platform**, not to copy the demo as it is.

## Read in this order

1. [README.md](README.md): what it does, in one page, with the end-to-end flow.
2. [01-elevenlabs-agent.md](01-elevenlabs-agent.md): the agent (name, settings, prompt, decision field) and how to create, edit and test it with the CLI.
3. [02-apis-and-backend.md](02-apis-and-backend.md): the ElevenLabs API calls, the backend endpoint, the database table and the auto-publish rule.
4. [03-phone-number.md](03-phone-number.md): how the phone line works today (Twilio imported into ElevenLabs) and how to move to an official Saudi number.
5. [04-adapt-to-your-platform.md](04-adapt-to-your-platform.md): where each piece goes in a real newsroom platform, including the Zaid backend in this repo.
6. [05-test-logs-troubleshooting.md](05-test-logs-troubleshooting.md): how to test, read the call logs, the known issues, and costs.
7. [code/](code/): the working reference files.

## Rules when you work on this

- **Never put keys or phone numbers in code, docs or chat.** The ElevenLabs key, the publish key and the callee list live in server environment variables only. Phone numbers never reach the browser.
- **An approval is a yes to one question.** The agent approves only when the editor says yes to «نعتمده للنشرة الحين؟». An unanswered or silent call is never an approval. Keep this rule whatever you change.
- **Every real call costs money and rings a real phone.** Test with text first (see file 05), ask the owner before placing a call, and never call anyone who does not know it is a test.
- **Change one thing per real call**, and read the conversation record before explaining a failure. Phone calls fail in ways text tests do not show.
- **Keep the agent prompt under about 1,800 characters.** Long prompts were linked to silent calls in earlier tests (not proven, but cheap to respect).
- Resource IDs in these files belong to Hussain's ElevenLabs workspace. In another workspace you create your own agent and import your own number, then use those IDs.
