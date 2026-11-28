# Supabase setup — static site, no accounts

The Memory Wall talks straight from the GitHub Pages site to Supabase’s REST and Storage APIs. There is no app server, login screen, or account setup. The existing site works in local preview mode until these values are configured.

## One-time setup

1. Create a Supabase project.
2. In **SQL Editor**, run `supabase-schema.sql`. It creates the board, memory and thread tables, and the public `memories` image bucket. Its anon policies allow anyone with the site/API details to read, add, move, and delete pins.
3. Copy the board UUID from **Table Editor → boards**.
4. In `supabase-config.js`, set:
   - `url`: the project URL from **Project Settings → API**
   - `publishableKey`: the publishable key (or legacy anon key) from **Project Settings → API Keys**
   - `boardId`: the UUID from the `boards` table
5. Publish the updated static files to GitHub Pages. Open the page and refresh; the board will load directly from Supabase.

The page uses only the public publishable/anon key. Do not put a `service_role` key in frontend files. Since there are no accounts or private board permissions, the board and uploaded pictures are public to people who can reach the site and its Supabase API. Keep only memories you’re comfortable sharing that way.

The page resizes photos in the browser before upload. Pins, captions, colors, creator labels, rotations, positions, and connections are stored in PostgreSQL; images are stored in the public bucket. No external JavaScript library or server is required.
