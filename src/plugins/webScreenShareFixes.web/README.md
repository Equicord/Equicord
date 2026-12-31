# WebScreenShareFixes

Fixes screensharing on chromium and vesktop clients.

- Removes the 2500kbps bitrate cap and raises the start bitrate of streams
- Enables stereo stream audio with a higher bitrate
- Uses hardware H264 encoding
- Fixes CPU usage growing endlessly while screensharing
- Prevents local audio playback during thumbnail generation

AV1 can be enabled in the plugin settings, but may cause issues like infinitely loading streams.
