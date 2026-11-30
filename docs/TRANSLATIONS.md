# Translations

Screen text is in `src/i18n/<lang>.json`, one file for each language, with the
same keys as `en.json`.

## Not yet reviewed

**The Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam, Odia
and Punjabi files were written by an AI model. No native speaker has reviewed
them.** Native review is future work. Until then, do not treat any wording as
correct.

The tests check structure only: matching keys and placeholders, the right
script, digits 0–9, and a short list of words that must not be on a parchi. They
**cannot check meaning, grammar or tone**. The forbidden-word lists need native
review too: they hold only common words for bill, invoice, receipt and GST.

## Review these first

A wrong word here does real harm.

| Keys | Why |
|---|---|
| `removal.*` | A reason tapped by mistake can teach the app that an item was wrong |
| `quantity.*` | The owner confirms how much goes on the parchi |
| `choice.*` | The owner picks which product was meant |
| `packing.*`, `card.*` | Packed, added and removed must not be confused |
| `parchi.*` | The customer reads these. It is never a bill or a GST document |
| `customer.*` | Telling two customers with one name apart |

Ask the reviewer to check the screen at a width of 360 px as well, and whether
shopkeepers would use these words for parchi and pehchaan.

## Rules for editing

- Keep every `{placeholder}`. Its position may change.
- Keep leading spaces: `parchi.itemAmount` starts with three.
- Use digits 0–9.
- Keep `WhatsApp`, `Bolke Order`, `Chrome`, `HTTPS` and `localhost` in Latin
  letters.
- Never use a word for bill, invoice, receipt or GST in a `parchi.*` text.
- Prefer counter language and familiar English loanwords. Keep buttons short.
- `language.self` is the language's own name. It appears in both pickers.

A missing or empty text is shown in English. `npm test` also reports it.

## Not translated

The shop name, customer names, pehchaan, transcripts and typed text are shown as
they are. Product names come from the catalogue, not these files; their regional
names and aliases also need native review.

The parchi is written in the screen language. A parchi language saved for each
customer is later work.
