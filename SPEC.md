Your users and their languages: Build a mobile-first web app called "Bolke Order" for owners of small kirana (grocery) shops in towns and semi-urban India. They use a cheap Android phone on a stand at a crowded, noisy counter, hands busy, so they speak instead of typing. Languages: Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam, Odia, Punjabi or English, with strong regional accents, often mixed in one sentence: local words for items and quantities, English brand names, numbers in either. The owner picks the shop language at setup; screen text and spoken replies use it. Each customer has a saved parchi language. Preload about 40 common products, each with brand, variant, pack size, unit, price in rupees and local aliases in every language (sugar: chini, sakhar, sarkarai, sakkare, khand), plus four saved customers, two named "Sharma ji" (Station Road, Gandhi Nagar).

The voice flow, step by step: One large mic button: tap to start, tap to stop; no wake word or always-on listening. The owner says:
1. The customer's list: "ek kilo chini, do Parle-G, Safola do litre wala" or "oru kilo sarkarai, rendu Parle-G".
2. An answer to a question: "Gold".
3. Edits: "Parle-G hata do" or "chini do kilo karo".
4. A new product: "naya item, Vim bar, das rupaye".
5. "total batao".
6. For a new customer: "WhatsApp bhejo, Sharma ji" and the number; for a saved customer: "Sharma ji ko bhejo".
7. "print karo".
Up to four parchis stay open as tabs for simultaneous customers. Send each phrase to an LLM that returns JSON: intent (add_items, answer, remove_item, change_quantity, new_product, show_total, send_whatsapp, print), customer name and phone if said, and items as {spoken_text, quantity, unit, matched_product_id or null, confidence 0–1}, matched only against catalogue names and aliases. It understands number words and units in the shop language, Hindi and English, and never invents products.

What the product says or shows back:
1. A live transcript while listening, then item cards with name, quantity, unit price and line total, and a running total at the top.
2. An unclear item first shows as a yellow card with two or three choices and the spoken question "Safola Gold ya Total?" After the answer, the card turns normal and the phrase is saved as an alias.
3. The card is removed or updated, the total changes, and it says "Parle-G hataya".
4. A card "Vim bar, 10 rupaye"; one OK tap adds it to the catalogue.
5. It says "Kul 345 rupaye" and shows the parchi: shop name, address, phone, date, time, parchi number, items, large total, customer name and the footer "list prepared by the shop". Never call it an official or GST bill.
6. A new number is shown large and read back. On "haan", it saves the customer (phone number is the unique ID) and opens a wa.me link with the parchi in the customer's language; the owner taps Send in WhatsApp. Saved customers go straight to WhatsApp.
7. The browser print view for 58 mm thermal paper and A4.
Every parchi is saved to a searchable History screen. Spoken replies are short, in the shop language (examples here are Hindi), and always also shown on screen.

Noise, accents, mixed languages and misheard input:
- Noise: the owner speaks close to the phone; tap-to-stop limits background talk; phrases with no item or command are ignored, not guessed.
- Accents: use browser speech recognition with the shop's locale (hi-IN, bn-IN, ta-IN…), swappable for an Indian-language speech API. The LLM gets the shop language and aliases, so "sakkare" still maps to sugar.
- Mixed languages: expected in every phrase; never force one language.
- Misheard item: confidence below 0.7 or several matches gives the yellow card, never a silent pick. No match gives a red card: "Ye item list mein nahi hai. Naya item jodein?"
- Misheard quantity: an unusual amount (over 20 units or 10 kg) triggers "Sach mein 50 kilo?"
- Misheard number: digits are always read back; "nahi" lets him repeat. An already saved number reuses that customer.
- Same name: saving an existing name asks "Sharma ji pehle se hain. Pehchaan bataiye?" and saves "Sharma ji, Station Road". If a name matches two customers, show both with pehchaan, last four digits and last purchase, and ask "Station Road wale ya Gandhi Nagar wale?"; never auto-pick.
- Pauses: auto-restart speech recognition while the mic is on.
- No internet or LLM error: keep the transcript, show "Internet nahi hai" with retry, and offer a typed text box.
Use local storage, no login, and one-thumb screens at 360 px. Success test: a five-item list in any supported language becomes a WhatsApp-ready parchi in under one minute, without typing.