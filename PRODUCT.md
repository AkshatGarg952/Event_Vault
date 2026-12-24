# Product notes

## Riya's problem

Riya is on the hook for the gap between an upstream service saying “sent” and her own app actually processing the event. During an outage she needs a trustworthy answer to four questions: what arrived, which app missed it, whether recovery is happening, and how to safely get the remaining events through. The primary action is to identify and replay an affected delivery without losing the evidence of what happened.

## How teams handle this today

Small teams often combine provider dashboards, application logs, ad hoc retry scripts, and a queue or webhook relay. Each view tells only part of the story, and replay is often detached from the record of the original attempt. Relayroom puts the event, destination-specific outcomes, response history, and replay action in one place. A failing receiver does not hold up a healthy one.

## Extra idea and cuts

The extra product idea is a plain-language delivery health summary: show what is healthy, what is blocked, and what recovery action is available. It matters because after an outage Riya is reconstructing impact under pressure; a count without a next step is not enough. I rejected charts and a broad integration catalog in favor of event-level evidence and a working simulator. Billing, team permissions, external receiver setup, and marketing pages are out of scope for this take-home.

## Visual direction and AI review

The interface uses a warm, restrained operations-room palette: paper-like surfaces, dark evergreen navigation, and a small chartreuse accent for healthy delivery. Monospace appears only for IDs and system labels. The hierarchy puts current health and recovery ahead of decorative analytics. This implementation is the first authored version; before submission, review it in-browser with realistic failure data and record specific visual changes from that first pass here.

## Next

Next I would add signed external endpoints and destination-specific secrets, then make replay filters and pagination work at larger volume. I would measure time from first failed delivery to recovery, the number of events requiring manual intervention, and whether users can identify and replay the right destination without help. The demo should also be tested with a 100-event burst and a receiver outage.
