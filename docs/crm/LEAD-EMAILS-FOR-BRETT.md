# The four form emails and the line under the button

**APPROVED by Brett on 1 Jan 2027 ("yes, to the emails and consent") and LIVE since that evening.** The site now sends these four emails. The eBook box, the quiz, Book Brett and the workbook no longer go to GoHighLevel; the Master's Edge application still does, until its follow-up emails are rebuilt.

*The rest of this page is as Brett saw it when he said yes.*

**What each one is for:** the person who just sent a form gets an answer from your own site within a minute, so nobody wonders whether it arrived.

**What I need from you:** for each of the five items below, "yes" or the words you want changed. When you say yes, that form's email turns on and that form stops going to GoHighLevel (the Master's Edge application keeps going to GoHighLevel until its follow-up emails are rebuilt).

The wording lives in one place in the site's code (`src/lib/lead.ts`). This page shows exactly what that code sends, with sample names.

---

## The checks (run before you saw this)

| # | Rule | eBook | Quiz | Speaking | Application | Proof |
|---|---|---|---|---|---|---|
| A1 | The facts check ran and is clean | yes | yes | yes | yes, one thing to look at | `factcheck` on this page: no wrong wording (37 phrases checked). One "look": point 4 below |
| A2 | It sounds like the Caring, Empowering Sage | yes | yes | yes | yes | Each one starts with what the reader gets and ends with one step they can take. No hype, no pressure. Your call in the end |
| A3 | Nothing was sent or switched on without your OK | yes | yes | yes | yes | All four are off in the code (`emailOn: false`). The database shows 0 emails sent to visitors by the new system |
| A4 | It does the job it is for | yes | yes | yes | yes | The job: confirm it arrived, give the download or say what happens next |
| A5 | The right people are named | yes | yes | yes | yes | You only. Manny and Total Success AI are not named |
| A6 | Corrections logged | does not apply | | | | You have not changed anything in these yet |
| A7 | What is not done is said plainly | yes | yes | yes | yes | See "Open points" at the bottom |
| E1 | Shown to you first, here and in the reply | yes | yes | yes | yes | This page, and the same words in the thread |
| E2 | Not sent | yes | yes | yes | yes | Off until your yes |
| E3 | Your email style, first-name greeting | yes | yes | yes | yes | "Hi [first name],", short lines, bullets, no long dashes, no price, no offer of your time |
| E4 | Sam Beard addresses | does not apply | | | | Not to Sam |
| E5 | Links are clickable and open | yes | yes | yes | does not apply | Book PDF, quiz page and speaking page each answer on the live site (checked today). The application email has no link |

**Four things to look at closely:**

1. **The sign-off "Stay sharp,"** is your trial sign-off. Keep it or cut it.
2. **"You'll hear back within 48 hours"** is a promise. It is already on the Book Brett page and the application page, so these emails repeat it. If you would rather not repeat it in writing, say so.
3. **I could not read what GoHighLevel sends today**, so these are written fresh. If you want your old words, paste them to me.
4. **The program's name in email 4.** Your facts sheet asks for "The Master's Edge by Brett Lechtenberg" at least once in a piece. Email 4 is from you and signed by you, so I used the name on the application page, "The Master's Edge Program". Say if you want the full form there.

---

## 1. Free eBook (the box on the Books page)

- **To:** the person who asked
- **From:** Brett Lechtenberg (brett@auth.brettlechtenberg.com)
- **Replies go to:** brett@brettlechtenberg.com
- **Subject:** Your free copy of How to Build a Rockstar Team
- **Attachments:** none

> Hi Maria,
>
> Here is your free copy of How to Build a Rockstar Team.
>
> [Download the book (PDF)](https://www.brettlechtenberg.com/books/how-to-build-a-rockstar-team.pdf)
>
> It is my guide to building, leading and keeping a team of motivated people who perform at their best.
>
> A good next step: [take the free Rockstar Team quiz](https://www.brettlechtenberg.com/rockstar-team-quiz). Six quick questions show you your team's #1 gap, and which part of the book to read first.
>
> If you have a question, just reply to this email.
>
> Stay sharp,  
> Brett Lechtenberg

---

## 2. Rockstar Team quiz

- **To:** the person who took the quiz
- **From:** Brett Lechtenberg (brett@auth.brettlechtenberg.com)
- **Replies go to:** brett@brettlechtenberg.com
- **Subject:** Your #1 team gap, and the book for it
- **Attachments:** none

> Hi Pat,
>
> Thank you for taking the Rockstar Team quiz.
>
> Your #1 gap: The Vision Gap.
>
> Here is your free copy of How to Build a Rockstar Team.
>
> [Download the book (PDF)](https://www.brettlechtenberg.com/books/how-to-build-a-rockstar-team.pdf)
>
> Where to start: Strategy 15: Communicate the Vision. That is the part of the book written for this gap.
>
> Your next step: read that part first, then pick one strategy and use it with your team this week.
>
> If you have a question, just reply to this email.
>
> Stay sharp,  
> Brett Lechtenberg

**The two lines that change with the result** (the same names and chapters the quiz shows on screen):

| Their #1 gap | "Where to start" says |
|---|---|
| The Recognition Gap | Strategies 1 to 8: Treat Them Like Rockstars |
| The Connection Gap | Strategies 9 to 10: Make Them Feel Like Family |
| The Ownership Gap | Strategies 11 to 12: Give Them Ownership & Control |
| The Feedback Gap | Strategies 13 to 14: Feedback & Investing in Progress |
| The Vision Gap | Strategy 15: Communicate the Vision |
| The Hiring Gap | Bonus: Hiring a Great Team (Including Millennials) |

---

## 3. Book Brett (speaking request)

- **To:** the person who sent the request
- **From:** Brett Lechtenberg (brett@auth.brettlechtenberg.com)
- **Replies go to:** brett@brettlechtenberg.com
- **Subject:** I got your speaking request
- **Attachments:** none

> Hi Dana,
>
> Thank you for asking about having me speak at your event for Acme Corp. Your request came through.
>
> Here is what happens next:
>
> - You'll hear back within 48 hours with availability and next steps.
> - Then a brief call, so I understand your audience, your goals and your vision for the event.
> - Every presentation is customized for the people in your room.
>
> While you wait, [you can see the speaker reel and recent talks here](https://www.brettlechtenberg.com/speaking).
>
> If anything changes on your side (the date, the place, the audience), just reply to this email.
>
> Stay sharp,  
> Brett Lechtenberg

"for Acme Corp" is the organization they typed. If they leave it empty, the line reads "…speak at your event. Your request came through."

---

## 4. Master's Edge application

- **To:** the person who applied
- **From:** Brett Lechtenberg (brett@auth.brettlechtenberg.com)
- **Replies go to:** brett@brettlechtenberg.com
- **Subject:** I got your Master's Edge application
- **Attachments:** none

> Hi Sam,
>
> Thank you for applying to The Master's Edge Program. Your application came through.
>
> Here is what happens next:
>
> - I personally review every application.
> - You'll hear back within 48 hours with next steps.
>
> If you think of anything you would like to add, just reply to this email.
>
> Stay sharp,  
> Brett Lechtenberg

---

## 5. The line under the button

This line is already on the live site (it went in with today's release, as the plan said). It is also saved in the CRM note as the person's OK.

**Under the button on the eBook box, the quiz, Book Brett and the application:**

> By sending this form you agree to get emails from Brett Lechtenberg. You can unsubscribe at any time.

**Under the email box on the workbook** (it has no Send button):

> By entering your email you agree to get emails from Brett Lechtenberg. You can unsubscribe at any time.

---

## For your information: the notice you get for every lead

This one is already on. It comes to brett@brettlechtenberg.com, and hitting Reply writes straight to the person. If something went wrong (the CRM did not save, their email did not go out), the subject starts with "Action needed:" and the first lines say what to do by hand.

> **Subject:** New lead: Speaking inquiry · Dana Sample
>
> Someone just sent a form on brettlechtenberg.com.
>
> Name: Dana Sample  
> Email: dana@example.com  
> Phone: (801) 555-0143  
> Form: Speaking inquiry (Book Brett form (brettlechtenberg.com/book-brett))  
> Organization: Acme Corp  
> Event type: Corporate Keynote  
> Tentative date: 2027-05-14  
> Location: Park City, UT
>
> Your CRM: saved (card "BL · Speaking inquiry · Dana Sample")  
> OK to be emailed: recorded  
> Their email from this site: sent  
> GoHighLevel copy: off
>
> Reply to this email to write to them directly.

---

## Open points

- **Not done:** none of the four emails has been sent to a real inbox yet. After your yes I send one live test of each to a test address and confirm it arrived.
- **The workbook has no email** of its own. It only files the person and tells you.
- **These are the "got it" emails only.** The follow-up sets (one per source) are Stage 4, and you see that wording separately.
