# Design

A blank default draws nothing. A site turns the line on by writing it.

| Where | Was | Becomes |
|---|---|---|
| library, article close | So, are you ready for your next breakthrough? / Let's Go | Read something else / Browse the library |
| library, wiki subtitle | The canon, page by page. | Every page, in order. |
| library, sessions heading | Work through it with {a-provider}. | Sessions |
| library, sessions text | … bring a real situation as it is, and leave with something to do. | Book a {session} with {a-provider}, and see the ones you have booked. |
| library, provider line | One hour, by video. Bring one real situation as it is; leave with one thing to do this week. | Choose a time. |
| library, book finder group | The one book you need right now, Answer the premises, and the rest | Removed |
| library and store, printed book | The Modern Edition, told again for today, the lines worth noticing | The summary, the full text, marked lines |
| pages, descriptions | The canon, one page each. / Books to keep, a membership that opens everything… / Essays and pieces, newest first. | Every wiki page. / Everything on sale. / Articles, newest first. |
| store, subtitle | Books to keep, a membership that opens everything, and a few things to wear. | Everything on sale. |
| store, membership | Every book. Every chapter. Everything new. (with its subtitle and three points) | Choose a membership (the rest blank) |
| store, hero | PDF & EPUB with every copy / Ships to the US, UK, EU, Canada & Australia / Key passages marked | Blank |
| store, inside every copy | The whole book in plain English, with the original right behind it. (seven more lines) | Removed |
| store, policies | All sales are final / five business days / made to order / International shipping available | Blank, or: Shipping is calculated at checkout. |
| store, cloth edition | … made in England | … |
| chat, after a call | Ten lines in a coach's voice | Thanks for the call today. If you have any questions, write to me here. |
| chat gate | … and hear back within a day or two. | … by text or voice note. |
| spaces, member panel | … have not taken a diagnostic yet. | Nothing to show yet. |
| support, saved reply on shipping | … within five business days and the carrier usually takes another week… | Your confirmation email carries the tracking link once your order ships. |

The demo's order email, sign-up email and orders page carried the same policy lines and are reworded too.

The two Typst templates (`book.typ`, `cover.typ`) keep their old fallback words. A site's words are always passed in, so the fallbacks never print, and the templates are part of an edition's identity: changing them would make every book already in print a new edition.
