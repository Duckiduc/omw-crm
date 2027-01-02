# Changes

## 1.0.0

The first public version. The app is now one shared customer base for a whole company.

**New**

- One workspace for the company, with administrators, managers, members and readers, and optional teams.
- Pages for companies and deals, with every call, email, meeting, note and file in one history.
- My day: what is late, what is planned, deals with nothing planned, and customers to contact again. Also as a morning email.
- The people you last spoke with, at the top of My day, with what is left to do with each.
- French and English, amounts in euros, and company details filled in from the French public register.
- Import from Excel, CSV and vCard, with a way back for 7 days. Duplicate warnings, merging, and a full export.
- Data protection: where data comes from, who objected to what, people kept too long, and erasure.
- Two-step sign-in, password links and an activity log.
- One command to install, one to update, and a backup every day.

**If you already use omw-crm**

- Professional contacts, companies, deals and activities become visible to every account. Personal contacts stay visible only to the person who created them, and are hidden until an administrator turns personal contacts on.
- Sharing records one by one is gone. Members edit their own records, and managers those of their team.
- Everyone's deal stages are merged by name into one pipeline.
- The "open registration" and "maximum users" settings are gone. People join by invitation.
- The app only answers on the server itself by default. If another machine reaches it directly, set `BIND_ADDRESS=0.0.0.0` in `.env`.
