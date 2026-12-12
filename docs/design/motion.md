# Two phones, one last slot

The demo is opt-in. Its purpose is to make the gap between a local claim and a server-confirmed assignment visible. Keyboard, touch and pointer use the same Play, Pause, Step, Reset and reconnection-order controls.

| Beat | Static frame and source |
|---|---|
| Context | **Open shift**, then **Offline**. Both replicas show the shift pulled from the running Fastify server. Source: actual HTTP trace for the shift, simulated connection state for the demo disconnect. |
| Transformation | **Claims queued**. Each real replica records its claim while transport is held back. Neither confirmed view has an assignment. Source: actual replica trace, simulated offline connection. |
| Resolution | **First server verdict**, then **Reconciled**. Sync the first phone, then the second, then pull again on the first. Each phone displays its own operation outcome, rejection code, and pulled assignment. Source: actual HTTP trace. |

- Each Play step waits 1,150 ms after the preceding stage settles. It gives readers time to compare the two phones. Network latency is outside that cadence and the stage stays put until the request settles.
- A changed outcome moves from 4 px below its anchor to rest and fades from 82% to full opacity over 220 ms, using cubic-bezier(0.2, 0, 0, 1). The confirmed assignment and headings stay in place. There is no animated progress counter or decorative loop.
- Pause holds the current stage. A request already sent may settle. Leaving the viewport or hiding the document cancels the next scheduled step and pauses the CSS effect. Returning resumes the selected play state with a fresh delay. Reset stops playback, aborts obsolete requests, cancels the earlier demo shift through the manager replica and opens a new one on the same date, two weeks after the current week, so repeated runs do not drift. Browser navigation aborts the scene.
- Reduced motion keeps a static, readable frame at every stage, with Step and Reset available. The stage description is a polite status message. Words and confirmed slot contents carry the meaning independently of color or motion.
- A failed sync holds the current stage and offers Step to retry. The engine deducts capacity only after server confirmation, and the UI prints the engine's actual rejection reason.
- React renders once per state update, with one bounded timeout and a CSS opacity/transform effect. There is no per-frame JavaScript, media asset or animation library. Background, narrow viewport and throttled CPU verification is recorded in the QA notes.

Independent claims on each phone originally shared working controls with the scripted steps, which could change the scenario before its intended claim stage. The replay uses isolated fixture replicas and the transport controls alone, while keeping either reconnection order available.
