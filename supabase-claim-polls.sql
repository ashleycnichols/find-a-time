-- Give the polls made before sign-in existed to one owner.
-- Do this once, after that person has signed in to the site at least once.
-- 1. Paste this into Supabase > SQL Editor > New query.
-- 2. Replace the placeholder with the email address they sign in with. Keep the quotes.
-- 3. Click Run. It should say how many rows were updated.

update public.polls
   set owner_id = (select id from auth.users where lower(email) = lower('PUT-YOUR-EMAIL-HERE'))
 where owner_id is null;
