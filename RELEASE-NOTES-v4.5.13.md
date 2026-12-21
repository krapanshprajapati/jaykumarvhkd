# Study Zone v4.5.13

## Large file upload limit
- Raised the Admin direct-upload limit from 10 MB to 5 GB per file.
- Kept 4 MB chunks so each Netlify Function request remains below the documented buffered payload ceiling.
- Increased the server-side maximum part count accordingly.
- Updated Admin Panel labels and validation messages.

## Important limits
- Netlify Functions have a 6 MB buffered request/response payload limit; binary payloads have an effective limit of about 4.5 MB due to Base64 overhead.
- Netlify Blobs documents a maximum of 5 GB per object.
- This application streams one logical file from multiple 4 MB Blob objects. The 5 GB cap is the app's configured ceiling, not a guarantee that every upload will complete on every connection or plan.
- Storage quotas, bandwidth, function invocation quotas, and account billing still apply.
