# Wevlix

Wevlix is a queue-management demo built for the SENG 330 course project. It provides a visitor kiosk, a staff console, and a public queue display for a single service counter.

## Live demo

[Open Wevlix](https://wevlix.vercel.app/)

## Project views

- **Visitor kiosk** ([index.html](index.html)): choose a department and service, then issue a queue ticket.
- **Staff console** ([dashboard.html](dashboard.html)): call the next waiting ticket, complete the current ticket, or skip it. The page also shows queue statistics and ticket history.
- **Public display** ([display.html](display.html)): show the ticket currently being served and the waiting queue.

## Run locally

1. Download or clone this repository.
2. Open `index.html` in a modern web browser.
3. Open `dashboard.html` in another tab to manage tickets.
4. Open `display.html` in a further tab to view the public queue.

The three pages use the same browser storage, so test them in the same browser profile.

## Demo scope and storage

Wevlix is currently a **same-browser demo**, not a multi-device queue service. Queue data is stored in the browser (using IndexedDB when available, with a local-storage fallback). Updates can be reflected between pages/tabs in the same browser, but the project does not currently use a shared online database or backend to synchronize different devices.

The demo has one service counter (Counter 01), and the listed departments share one queue.

## Main files

- `index.html`, `dashboard.html`, `display.html`: the three user-facing pages.
- `queue.js`: queue data, storage, and ticket-state operations.
- `app.js`: page interactions and display updates.
- `style.css`: shared interface styles.

## Contributors

- [@mohalselwi](https://github.com/mohalselwi)
- [@Abdo-Ar7](https://github.com/Abdo-Ar7) — README documentation and local demo guide.
- [@YASERAL-GABRI](https://github.com/YASERAL-GABRI) — Queue management prototype development and README updates.
- [@ebraheemkhominy](https://github.com/ebraheemkhominy) — **EBRAHIM ALKHUMAINI SAIF ALKHULAIDI**, Developer 3 (Dashboard Developer).
