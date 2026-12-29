# Share to an issue

Install the web app over HTTPS in a browser that supports
[Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target),
such as Chrome on Android. Open the app once so the service worker is active. An existing
installation may need a manifest update before the app appears in the share sheet.

## Check on a phone

1. Sign in and open a project. Leave push notifications off.
2. In the browser, share a link to the installed app. The issue form opens with the last project
   selected. The description should contain the link once.
3. Close the form. Check that no issue was created.
4. Share several photos from the gallery or a PDF from the file manager. Reload the page. The
   original files should still be there. Remove a file, edit the title and choose another project
   in the form's header. The title and the remaining files should stay. Create the issue and check
   its project and attachments.
5. Reopen the same draft URL. It should report that the share is unavailable.

## Delivery and storage

The manifest sends a multipart POST to `/issue/share-target`. The web app registers the same
service worker as [Web Push](web-push.md) without requesting notification permission. The worker
intercepts only a POST to that path on the app origin. It keeps the form in Cache Storage and
redirects to the authenticated page with a random draft ID. If the worker does not intercept the
request, the proxy redirects to an error page without forwarding the form to sign-in.

A share can contain up to 10 files, 50 MiB in total and 50,000 characters of text. The instance's
attachment limits also apply. The original share can be opened for 15 minutes in the same browser
profile. An expired entry is deleted on access or on the next share, and only the three newest
shares are kept. Closing the form or submitting it deletes the entry immediately. Signing out, or a
session the API refuses, deletes all of them. Only the tab that deletes an entry can submit it. If
issue creation fails, retry in the open form. Reloading loses edits and any share already submitted.

A page on another site can send a form to this path without naming its origin, so the shared text
is not trusted. The form never creates the issue on Enter, only on a press of **Create**. A shared
SVG is listed without a preview, because a script in it would run as the app in a tab of its own.

The normal issue form creates the issue first, then uploads the files. If an upload fails, the
issue still exists. Open it to add the missing file.
