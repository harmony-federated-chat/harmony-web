# Changelog

Changes to the web client. Entries before the repository split (2026-12) were moved here from the harmony monorepo; the libraries and server are in the harmony repository.

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Two fingers no longer zoom the installed app on a phone; pictures keep their own zoom.
- Writing a message of several lines no longer hides the newest messages behind the field.
- Communities and roles come along when an account moves: "Finish a move" brings them, says what did not come and can try again. Running it again does the same for an earlier move.
- Server administrators can block other servers: Settings, Administration, Servers lists them with their people and reports.
- Administration has tabs, with a report inbox (Reports) and a list of communities that can be closed, opened again and deleted (Communities).
- "Report this server", in the menu and on the profile of somebody from another server, tells the administrator of your own server.
- When the administrator closes a community, its members are told.
- Community settings have a "Servers" page: everyone, everyone except some servers, or only some servers can take part.

### Fixed

- If the app stops working after it was in the background, or while a message is being sent, it loads itself again. What you were writing is kept.
- Confirming with a passkey on a phone works also when the phone opens the way back in another window than the one that asked.
- On a phone a message held with a finger opens its menu reliably, also on a picture, and no text is selected instead; the menu has "Copy text".
- On a phone a swipe to the right anywhere in a chat opens the communities and channels. It had to begin at the edge, which is Back on Android.
- "New version available" goes away after Reload also when the browser is slow to let the new version take over, as on a phone: the page is the new version at once.
- Names in the chat have the colour of the person's highest role with one, as in the desktop app. Pale and dark colours are adjusted so that they can be read in both themes.
- The Roles page of the community settings fits a phone: the list first, and a role opens on its own with a way back.
- A message in an open conversation counts as read only while the window is in use. The phone's notification then shows who wrote and what, where it said only that something came. One about messages that were read elsewhere goes by itself.
- "Is this still your profile?" no longer closes by itself, and its notice no longer goes away, when an older answer comes in after the question.
- Voice channels can be dragged into another order (with "manage channels").
- A community emoji as status shows its picture instead of `:name:`, and "Set status" offers the emoji of all communities, each saved with its own. The picture shows also while other servers are in use and for communities you are not in, and "Set status" says when it is a picture only on another server.

### Changed

- On a phone the bar at the bottom is gone: direct messages are in the left menu, behind the button at the top of the community rail, and every screen has a button that opens the menu.
- "Harmonizing..." stands where the app or a conversation is loading.
- A message that waits for its keys shows "Harmonizing..." for the first few seconds, and says what it waits for only if that takes longer.
- Folders in the server list look and work as in the desktop app: the folder shows the pictures of its first four communities, and an open folder is a column of its own beside the list, with its name on top. An unnamed folder is called "Folder 1", "Folder 2" and so on.
- An account without a passkey is asked to add one before anything else: without one it could not sign in again.
- "Add a passkey" works also when the sign-in page of your server has forgotten you: it opens a one-time link that lets you in.
- The app starts faster: its frame shows once it knows who is signed in and the lists fill in, and the installed app opens from its own copy instead of waiting for the server (a new version is offered as before).
- "Start fresh to be safe" is now "Trust only this device", below the list of sessions, and says what it does in short points; on a device that waits for approval it is "Continue without old messages".
- A call without video shows everybody as a round profile picture with the name below, in the middle of the view; the tiles beside video show the picture too.
- "Add another device" in the settings is one button, "Add a device", and then one step at a time: phone or computer, the QR code or the code, and it moves on by itself when the new device signs in. "Enter a code from my other device" on the sign-in page goes one step at a time too.

### Added

- Notifications while Harmony is closed say who wrote and what, on a phone too. The message is read and checked on the device; the server and the push service still see only which channel it is in. What cannot be read in a few seconds shows "Open Harmony to read it." as before. The settings have three choices for this device: "Name and message", "Name only" and "Nothing about it"; they count for an open tab's notifications too. A notification goes away when its conversation is read in the app. Turning notifications on downloads 5 MB more.
- Your name, bio, avatar and banner are now signed by your device once you have seen them, so a change made by a server can be told: a profile that was tampered with shows only the address, and the profile card says so, or that a profile was signed before and is not now. A profile that was never signed shows as before. If a device you no longer trust set something, you are asked whether it is still your profile. A new picture is shown before it is used, and pictures can be removed. Needs servers that are up to date.
- A reminder while there is no key backup: "Set up" opens it, "Later" puts the reminder off for a week on this device. The settings say it too.
- The largest file is what the server of the conversation says (50 MB where raised), not 25 MB written into the app.
- Emoji of all your communities can be used in every conversation, in messages and reactions, and readers who are not in their community see them. What cannot be sent somewhere is shown dimmed. Stickers stay in their community. Needs servers that are up to date.
- "Get the desktop app" in the settings and on the sign-in page, when the server offers it at `/download` (not on phones).

### Fixed

- In a narrow chat beside the main one the title has room: "Open as main chat" is an icon. The buttons over a message go on in a second row there and are no longer cut off.
- "Add a device" shows the server's address beside the code: the desktop app asks for it.
- The menu button of a channel is part of its row, not a column beside it.
- Your own profile no longer lists communities in common with yourself.
- In a call, the small tiles under the large picture are in the middle.
- "I am new here" on an invite link leads to the page for a new account again, also when the app was opened before on that device. It showed the sign-in instead.
- Emoji of other communities: another file of a reaction's picture is tried when one does not open; the same picture is kept once, and the picker fetches only what is scrolled to.
- A message with a time such as 12:30:45 no longer waits before it is sent, and one with `:name:` waits a few seconds at most.
- Text full of `<` no longer stalls sending.
- Somebody else reacting with an emoji of the same name is no longer merged into your reaction.
- Reacting with a custom emoji from the picker or the quick reactions never takes over somebody else's picture of the same name; only pressing their reaction joins it.
- A new channel no longer shows twice for the one who made it, when the answer came before the event.
- Dragging a community or folder in the rail shows where it will land (a line between icons, or a frame for a folder) and every place can be reached, the top too: the upper and lower quarter of an icon put it before or after. The same inside an open folder, and the menu has "Move to top".
- Somebody who chose Invisible is no longer seen online while the app connects or is reloaded. The status chosen (Online, Idle, Do not disturb, Invisible) is remembered on the device until signing out. The status menu shows what was chosen here; when another device makes others see something else, a line says so.
- A persona no longer shows its account: not in call tiles of a voice channel, in a message request, when its owner leaves a place, while the members load, in the first notification of a conversation or in the question before blocking. A nick in a community wins over the persona's name and stays in that community.

### Changed

- A server typed as `http://` is refused unless it is `localhost` or a name under `.localhost` (`127.0.0.1` too), and the app says to use `https://`, also at sign-in over plain http.
- The message list is one stop for Tab. Arrow up and down go between messages, arrow left and right (or Enter, and Escape out) reach a message's buttons, Tab goes on to the message field, and typing a letter anywhere starts writing there.
- On a touch screen a tap on a message does nothing any more. A long press opens its actions at the bottom of the screen: the quick reactions, then the actions with words. A tap outside, Escape or Back closes them.
- The cursor is in the field that was just opened: after Reply, Edit, choosing or pasting a file, "Message" in a profile, starting a thread and, on a computer, opening a channel. Files can be pasted into the message field.
- Arrow up in an empty message field edits your last message there; Escape goes back.
- Messages from the app stand above the text field, go away by themselves (errors later, and not while the pointer or the focus is on them), and say what happened without codes or names of permissions. "You have no personas yet" has a button to the settings.
- Pin is shown only to those who may pin, every button on a message has a tooltip, and the row of buttons no longer covers its message.
- The two ways to sign in with another device are named "Show a code to approve on my other device" and "Enter a code from my other device". The second takes the code or link from "Add another device", or a one-time link from an administrator; its field takes the width and has the cursor when it opens.
- While a confirmation window is open, the app says "Confirm in the window that just opened." with "Open it again" and "Cancel".
- "Approve" pressed before the new device has asked waits for it up to 10 seconds instead of showing an error.
- Plain words: "your server" and "your server's sign-in page" instead of technical names.
- A mark on the messages icon says that a message request waits, and the sender reads "<name> sees this as a request until they accept" until it is accepted.
- An account without conversations and communities sees three buttons: "Join with an invite", "Create a community" (where the server allows it) and "Write to somebody".
- "Write to somebody", also above the list of conversations and in Ctrl+K for an address: type `name@server` or pick somebody you know. Several people start a group conversation, with an optional name.
- An invite link opened without being signed in shows the invitation first, then: "I have an account here", "I have an account on another server" (type it and go there with the invite) and, where the server allows it, "I am new here".
- A channel that does not exist has a button back to the start page.
- You can leave a community, from the menu of its icon or its settings, and block or unblock people from their profile and the member menu; blocked people are listed under "Who can message me".
- Messages of people you block are hidden behind a line with "Show", give no notification, unread mark or typing, their calls do not ring, and a conversation with only the two of you leaves the list until you unblock.
- "Show as..." in the menu of a community's icon opens for that community.
- Being kicked or banned from the community on the screen takes you to the start page and says so.
- Logging out on your only device without a key backup asks first, and the settings no longer name other devices when there are none.
- Administration: after a user failed to load, a login link for the one on the screen is shown.
- Message requests name the server a conversation is on when it is not the sender's.
- Webhook messages show the webhook's name and are marked as from a webhook.
- A refusal of the server is shown as a sentence, and the permissions dialog greys out choices the server would refuse.
- An edit stays open until the server has it, and a failed one is told.
- The voice channels of a community you just joined stay in the list.
- After signing out the page is loaded anew. A session that ended is told also when the server answered late, and of two sign-ins at the same moment one is told.

### Security

- Harmony runs in one tab or window of a browser at a time, so that two cannot overwrite each other's encryption keys. Another tab says that it was opened somewhere else, with a button "Use it here"; if the other tab has unsent messages, drafts or files, it says so before they are lost. After the first start of this version there is no way back to an older one without signing in again, which makes new keys. A tab that signs in takes over, and a waiting tab starts by itself when the other one is closed. A click on a notification goes to the tab that runs it.
- Signing out removes your keys from the browser at once, also when the server cannot be reached or does not answer.
- When a session was ended from elsewhere, also while the browser was closed, the app says so and removes your keys once the server has said so twice. A wrong clock or an error page on the way no longer removes them.
- A chat in which nothing can be sent says why and what can be done, and the notice about it names the chat.
- When a server lets a device into an encrypted chat that its user did not approve, nothing is sent there, and a notice says why. It goes on by itself once the device is approved or removed.
- When a device in an encrypted chat cannot be checked because its user's server does not answer, nothing is sent there, and a notice says so.
- Nobody can read a community's encrypted chats without being seen: the member list also shows people the server leaves out, and when the server says that somebody in the encrypted chats is no member, nothing is sent there and a notice says who it is.

### Fixed
- A first message that could not be sent goes back into the input field.
- "Join with an invite" and "Create a community" on the start page also work on a phone after the Messages tab was used.
- Writing to somebody: a group is only made when everyone in it can be reached, a persona shows from the first request, blocked people and people who already asked are handled, and closing the dialog stops it.
- Invites: a server that does not answer is no longer called an expired invite, a look-alike server name is shown as it is, and the invitation stays through a cancelled sign-in.
- A forum post sent again after a lost answer is not posted twice.
- A message that was stored although its answer was lost does not come back into the input field when its channel is no longer private.
- A forum post with another file of the same name is a new post.
- A sign-in that lost to one in another tab no longer leaves its device on the account.
- A tab that was taken over while it signed in saves nothing and says what happened.

- After a break in the connection, an edit no longer stays hidden because the device of the message was checked, or somebody reacted, at the same moment.
- A call that ends while the conversation is loading is no longer missing from it.
- A message you send is no longer shown twice for a moment, and sending it again after a lost answer no longer posts it twice.
- A message that could only be read later no longer counts as unread twice, or notifies twice.
- A server that does not answer no longer keeps messages and direct messages of other servers from arriving.
- An edit that could not be read at once shows up as soon as it can, without a reload. Before, the old text stayed.
- A folder or pinned channel no longer disappears when it is made right after another change to the server list.
- A message written right after a reload is read within a few seconds also when somebody had just joined. Before, it could take 40 seconds, or was not sent (`e2e/keys-after-reload.spec.ts`).
- "Add or rename passkeys" and "Sign in with a one-time code or link" work: the browser did not let the app look up the identity provider, so both failed. They now go through the server.
- Administration: a login link is no longer shown under the name of whoever is selected when it arrives; while a request waits for a confirmation the buttons wait too, and the page says to confirm. A save that finishes no longer selects the saved user again.
- Changing an e-mail address, making somebody a server administrator and making a login link (for a new device or for another user) ask for the passkey confirmation the server now requires. "Add or rename passkeys" opens the identity provider directly, so that it also works without a passkey.
- Files posted in communities and DMs of other servers open and can be saved.
- After a longer break, missed messages, edits, deletes, channels and members show without a reload of the page.
- A renewed certificate is kept; when the session is over, the app says so and offers to sign in again.
- "Retry" sends a message with its files.
- A community that cannot be loaded no longer stops live messages in the others.
- A community joined on another server is still there after a reload.
- Restoring the key backup says when parts of it could not be opened.
- A community whose server does not answer stays in its place, says so, and comes back by itself.
- What arrives while messages are loaded again is kept, and a failed load is tried again.
- The arrangement of the communities is loaded again after a break, and an old one is not saved over a newer one.
- Before signing in again the app says what happens to older and unsent messages.
- A server that keeps coming and going no longer reloads everything each time, and what is gone is not tried for ever.
- Messages missed during a long break are not marked as read without having been scrolled to.
- "Retry" no longer sends a message a second time when the app could not look whether it had arrived.
- "Synced with category" can be turned off again, "Try again" after a failed sign-in works, a request goes from the list once its conversation is open, and a webhook's name is marked in replies, pins, search and notifications.
- During a server outage, conversations stay listed by the server that keeps them, and one that could not be loaded is loaded when the server is back.

### Added

- Voice and video (harmony-voice): voice channels in the channel list with participants and speaking rings, a call panel (mute, deafen, camera, screen share, devices, leave), a video grid with speaker view and layer choice by tile size, moderator actions in the member menu, and SFrame end-to-end encryption of the media in a transform worker. The e2e script builds the `harmony-sframe-wasm` package into `src/lib/wasm-sframe`. Your own speaking ring comes from the local microphone level, device choices are remembered, and voice channels can be renamed, given permissions and deleted from their menu.

- Web: personas (create, edit, picture, delete; "Join as", "Create as", "Message as", "Show as"; names and pictures per place; a draft DM started as a persona carries it in its first message), Settings, Bots (keys shown once), Settings, Administration (users, signup links, server settings), administrators' login links under Sessions, moving the account, bot `/command` invocation with live `CommandsUpdated`, and the member list following joins and leaves live, like the desktop.
- Web: threads, forum posts (with attachments) and announcements; conversation lanes (threads, pins, extra chats, members; collapse, resize, "Make main"); a DM opened beside the main chat; recent channels and Ctrl+K quick search; back and forward through places, like the desktop.
- Web: presence at start (`ready` presences and community focus), mentions encoded as `<@fid>`, `<@&role>` and `@everyone`, role, `@everyone` and `/command` suggestions, live pin updates, like the desktop.
- Web: chat client shell (communities, channels, DMs, timeline, composer, members, settings,
  invites) on a mock backend; single-page-app mode; dark and light themes.
