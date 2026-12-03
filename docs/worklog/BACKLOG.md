# Baad mein banane wale kaam (backlog)

Ye kaam aap ne approve kiye hain lekin "baad mein" ke liye rakhe hain. Jab kahein, yahin se shuru karenge.

## 1. Client onboarding form (approve hua: 29 Nov 2026) ✅ ban gaya 3 Dec 2026 (dekhein [2026-12-03](2026-12-03.md))
**Masla:** har naye client ke liye aapko khud uske business ki maloomat (services, prices, area, timings, FAQs) assistant form mein bharni padti hai, ~15 minute.

**Hal:**
- Deal ke baad client ko ek private link bhejein, jaise `…/onboarding/<token>`.
- Client khud ek aasaan form bharta hai:
  - business ka naam aur website
  - services aur prices
  - service area aur timings
  - aam sawal
  - leads kis email par jayen
  - brand color
- Form bharte hi us client ka **assistant draft** khud ban jata hai (status: Paused) aur aapko email aati hai.
- Aap admin mein check kar ke "Active" karte hain aur install code bhej dete hain, ~2 minute.

**Faide:** aapka waqt bachta hai, maloomat client ki apni zabani hoti hai (kam ghaltiyan), aur client ko service professional lagti hai.

## 2. Client portal (approve hua: 30 Nov 2026) ✅ ban gaya 3 Dec 2026 (dekhein [2026-12-03](2026-12-03.md))
**Masla:** client (jaise plumber) ko leads sirf email se milti hain, aur wo bhi Resend domain verify hone ke baad. Us ke paas apni saari chats aur leads dekhne ki koi jagah nahi. Admin ka Team login dena ghalat hai, kyunke us mein saare clients ka data khul jata hai.

**Hal:**
- Invoice link ki tarah har client/assistant ke liye ek **private link**, jaise `…/portal/<secret-token>`. Login ki zaroorat nahi, sirf parhne ke liye.
- Client sirf **apna** data dekhega:
  - is mahine ki chats, leads aur messages ki ginti
  - leads ki list (naam, phone, email, kya chahiye, waqt)
  - har chat ka poora transcript
  - leads ki **CSV download** (Excel ke liye)
- Admin mein assistant page par "Copy portal link" aur "Naya link banayein" (purana link band ho jaye).
- `noindex`, aur doosre client ka data kabhi na dikhe.

**Faide:** client ko lagatar nazar aata hai ke service kaam kar rahi hai (retention), aap ka forward karne ka kaam khatam, aur email fail ho to bhi leads milti hain.

## 3. Doosre ideas (pehle zikr hue)
- `/demo` page: misali business ki website par assistant, taake prospects ko seedha link bheja ja sake.
- Overview par "chat leads" tile, aur client ko mahana report email karne ka button.
