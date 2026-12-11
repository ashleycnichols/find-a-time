# Find a time

A small availability poll for your group, like When2meet. People type their name, drag across the times they're free, and the page shows which times work for the most people.

Everyone sees the times in their own time zone. The site detects each person's zone automatically, and they can change it from the menu at the top of the poll.

It's a static site: plain HTML, CSS and JavaScript, with no build step. Answers are stored in a free Supabase database.

## How it works

- **Create a poll:** pick the days, the hours, the slot length and the time zone those hours are in. You get a link to share.
- **Creator accounts:** anyone who wants to make polls taps **Create creator account** on the home page, enters their name and email, and opens the link emailed to them. After that they sign in the same way, with no password. Only a signed-in owner can create polls, see their list of polls, copy a poll's link, and edit or delete it. **Your polls** on the home page is the same on any device you sign in on.
- **Answering needs no account:** anyone with a poll's link can open it and add their times, just by typing their name.
- **Answer a poll:** type your name, then mark each day separately by dragging up or down that day's column, or tapping single slots. Changes save automatically. Typing the same name later lets you edit your times.
- **Group view:** the darker a time, the more people can make it. Point at or tap a time to see a pop-up of who's free and who isn't.
- **Hours you see:** each person picks which hours to show, like 7:00 to midnight in their own time zone. Polls that run more than 16 hours a day start that way automatically, so nobody has to scroll past the middle of their night. **Show all hours** brings everything back. Long polls also get shorter rows and scroll inside their panel.
- **Only hours someone can make:** a tick box on the group grid hides hours nobody has marked.
- **Days apart:** when the chosen days aren't next to each other (say, three weekends), a dotted break separates them in the grid.
- **Best times:** a ranked list of the time blocks the most people can make. Point at one to highlight it on the grid.
- **Share a time:** double-click a time in the group grid (or tap it twice on a phone), or click one of the best times. A card shows that time in each person's own time zone and whether they can make it. Use **Start** (in 15-minute steps) and **Length** to set the exact event, then **Copy as text** to paste into a chat, or take a screenshot.
- **Finding your time zone:** type a city, country, abbreviation or offset ("Kraków", "Boston", "Ireland", "EST", "GMT+1") and pick from the matches, which show each zone's current time. If you've switched away from your own zone, a link switches you back.
- **Time zones:** every slot is stored as an exact moment in UTC. Each person's grid is laid out in their own zone, so 18:00 in Dublin shows as 13:00 in New York. If the shift crosses midnight, the grid adds the extra day.

## Set up (about 10 minutes)

### 1. Create the database

1. Sign up at [supabase.com](https://supabase.com) and create a new project. The free plan is enough. Any region works.
2. When the project is ready, open **SQL Editor**, click **New query**, paste in everything from `supabase-setup.sql`, and click **Run**. You should see "Success. No rows returned".
3. Go to **Project Settings > API** (it may be called **API Keys**) and copy two things:
   - the **Project URL** (looks like `https://abcdefgh.supabase.co`)
   - the **anon public** key, or the **publishable** key if that's what your project shows

   Don't use the `service_role` or secret key. It would give anyone full control of your database.

### 2. Turn on sign-in

1. In Supabase, go to **Authentication > URL Configuration**.
2. Set **Site URL** to your site's address, e.g. `https://<your-username>.github.io/<repo-name>/`.
3. Under **Redirect URLs**, add the same address with `**` on the end, e.g. `https://<your-username>.github.io/<repo-name>/**`, and save.

Email sign-in is on by default (**Authentication > Sign In / Providers > Email**). Supabase's built-in email only sends a few sign-in emails an hour, which is fine for a group of friends.

### 3. Add your details

Open `config.js` and fill in the two values:

```js
supabase: {
  url: "https://abcdefgh.supabase.co",
  key: "your-anon-or-publishable-key"
}
```

You can also change `siteName` to whatever you want the site to be called.

It's normal for the anon key to be in a public repo. It only allows what the rules in `supabase-setup.sql` allow.

### 4. Publish on GitHub Pages

1. Create a new repository on GitHub and upload all the files in this folder.
2. In the repository, go to **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a minute or so, your site is live at `https://<your-username>.github.io/<repo-name>/`.

## Editing and deleting polls

- Sign in, open one of **Your polls**, and click **Edit poll**. You can change the name, days, hours or time zone, or delete the poll.
- Only the person who made a poll sees **Copy link** and **Edit poll**. Everyone else just sees the poll.
- When you change the days or hours, people's answers are kept for any times still in the poll. Changing the slot length means people need to mark their times again.

## Updating an existing site

If your database was set up before sign-in existed:

1. Do step 2 above (URL Configuration).
2. Run the new `supabase-setup.sql` in the SQL Editor. It keeps your polls and answers, and removes the old manage links and admin password.
3. Sign in on the site. Polls made before accounts existed show under **Did you make any of these?** Tap **This is mine** on yours (or **This is my poll** on the poll's page). Claiming works on trust, and once a poll is claimed, only its owner sees it in a list and can edit it or copy its link.

## Try it before setting up

If `config.js` has no Supabase details, the site runs in demo mode. Everything works, but answers are only saved in your own browser, so nobody else can see them. A yellow banner shows while you're in demo mode.

To run it on your computer, serve the folder with any local web server, for example `python3 -m http.server`, then open `http://localhost:8000`. Opening `index.html` directly from your files won't work, because browsers block the scripts.

## Things to know

- **Answers are open to anyone with the link:** like When2meet, anyone with a poll's link can see everyone's names and change any answer. Without the link, nobody can list polls or read answers. Fine for a friendly group, not for anything sensitive.
- **Updates:** the group grid refreshes every 5 seconds while the page is open.
- **Supabase free plan:** projects are paused after about a week with no activity. If the site stops loading responses, open your Supabase dashboard and restore the project. Your data is kept.
- **Limits:** a poll can have up to 2,000 time slots (for example, 6 weeks of 9:00 to 21:00 in 15-minute slots is too many, but in 30-minute slots it fits).

## Credits

Hourglass photo by [Aron Visuals](https://unsplash.com/@aronvisuals) on [Unsplash](https://unsplash.com/photos/selective-focus-photo-of-brown-and-blue-hourglass-on-stones-BXOXnQ26B7o).
