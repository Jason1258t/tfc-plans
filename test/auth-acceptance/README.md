Run `npm run test:freellmapi-auth` with repository dependencies and a JDK (the
Firebase CLI may download its emulator on first run). No Firebase login or real
configuration is needed. The fixed demo project and both emulator endpoints are
loopback-only. Do not reuse the ports for another emulator session.

This uses the real Firebase Auth SDK with the Auth emulator, tests the repository's
Firestore rules against the document read by the FreeLLMAPI admin panel, and uses
one synthetic anonymous account. Signed-out and guest reads must fail, and the same
account must succeed after its test admin claims are assigned and its token refreshed.
The test does not render the React page, exercise production App Check, or open the
synthetic admin URL.
