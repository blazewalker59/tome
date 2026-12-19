/**
 * The starter sets: curated, fixed checklists. Each pack is opened from ONE
 * set you choose. Books are referenced by Hardcover id where the catalog
 * already has them; gap entries (no id) are found on Hardcover by title +
 * author when an admin runs "Sync sets" (see `src/server/impl/sets-admin.ts`).
 *
 * Rules: mostly recognisable, some respected deeper cuts, series openers and
 * standalones only, at most two books per author, one set per book.
 * Readable lists: research/tome-direction/sets-final.md.
 */

export interface SetBookSpec {
  /** Hardcover book id (= catalog id). */
  id?: number;
  title: string;
  author: string;
}

export interface SetSpec {
  slug: string;
  name: string;
  /** Two letters printed on the card foot with the collector number. */
  code: string;
  pitch: string;
  books: ReadonlyArray<SetBookSpec>;
}

export const SETS: ReadonlyArray<SetSpec> = [
  {
    slug: "modern-fantasy",
    name: "Modern Fantasy",
    code: "MF",
    pitch: "Magic now: the fantasy everyone's talking about, from book one.",
    books: [
      {
        id: 328491,
        title: "Harry Potter and the Philosopher's Stone",
        author: "J.K. Rowling",
      },
      { id: 379217, title: "The Name of the Wind", author: "Patrick Rothfuss" },
      {
        id: 369692,
        title: "Mistborn: The Final Empire",
        author: "Brandon Sanderson",
      },
      { id: 386446, title: "The Way of Kings", author: "Brandon Sanderson" },
      { id: 644, title: "A Game of Thrones", author: "George R.R. Martin" },
      {
        id: 428290,
        title: "A Court of Thorns and Roses",
        author: "Sarah J. Maas",
      },
      { id: 39629, title: "Throne of Glass", author: "Sarah J. Maas" },
      { id: 714600, title: "Fourth Wing", author: "Rebecca Yarros" },
      { id: 1898835, title: "Six of Crows", author: "Leigh Bardugo" },
      { id: 427736, title: "Ninth House", author: "Leigh Bardugo" },
      { id: 383598, title: "Circe", author: "Madeline Miller" },
      { id: 80378, title: "The Song of Achilles", author: "Madeline Miller" },
      { id: 175280, title: "Piranesi", author: "Susanna Clarke" },
      {
        id: 212183,
        title: "Jonathan Strange & Mr Norrell",
        author: "Susanna Clarke",
      },
      {
        id: 427524,
        title: "The Invisible Life of Addie LaRue",
        author: "V. E. Schwab",
      },
      { id: 374090, title: "A Darker Shade of Magic", author: "V. E. Schwab" },
      { id: 375064, title: "The Night Circus", author: "Erin Morgenstern" },
      {
        id: 436805,
        title: "The House in the Cerulean Sea",
        author: "Tj Klune",
      },
      { id: 475214, title: "Legends & Lattes", author: "Travis Baldree" },
      { id: 380764, title: "The Lies of Locke Lamora", author: "Scott Lynch" },
      { id: 383404, title: "The Blade Itself", author: "Joe Abercrombie" },
      { id: 427336, title: "Assassin's Apprentice", author: "Robin Hobb" },
      { id: 427825, title: "The Fifth Season", author: "N. K. Jemisin" },
      { id: 143200, title: "The Poppy War", author: "R.F. Kuang" },
      {
        id: 496492,
        title:
          "Babel, or The Necessity of Violence: An Arcane History of the Oxford Translators' Revolution",
        author: "R.F. Kuang",
      },
      { id: 657, title: "American Gods", author: "Neil Gaiman" },
      {
        id: 380549,
        title: "The Ocean at the End of the Lane",
        author: "Neil Gaiman",
      },
      {
        id: 434342,
        title:
          "Good Omens: The Nice and Accurate Prophecies of Agnes Nutter, Witch",
        author: "Terry Pratchett Neil Gaiman",
      },
      { id: 219252, title: "The Lightning Thief", author: "Rick Riordan" },
      { id: 355708, title: "The Golden Compass", author: "Philip Pullman" },
      { id: 77104, title: "The Eye of the World", author: "Robert Jordan" },
      { id: 89809, title: "The Last Wish", author: "Andrzej Sapkowski" },
      { id: 320166, title: "Uprooted", author: "Naomi Novik" },
      { id: 92337, title: "Spinning Silver", author: "Naomi Novik" },
      { id: 20941, title: "Gideon the Ninth", author: "Tamsyn Muir" },
      { id: 446681, title: "Dungeon Crawler Carl", author: "Matt Dinniman" },
      { id: 594985, title: "The Will of the Many", author: "James Islington" },
      {
        id: 772009,
        title: "The Tainted Cup",
        author: "Robert Jackson Bennett",
      },
      { id: 427666, title: "Jade City", author: "Fonda Lee" },
      { id: 203347, title: "Storm Front", author: "Jim Butcher" },
      { id: 89506, title: "Kings of the Wyld", author: "Nicholas Eames" },
      { id: 445706, title: "The Sword of Kaigen", author: "M.L. Wang" },
      { id: 554760, title: "Blood Over Bright Haven", author: "M.L. Wang" },
      {
        id: 1244658,
        title: "Emily Wilde's Encyclopaedia of Faeries",
        author: "Heather Fawcett",
      },
      { id: 455976, title: "Nettle & Bone", author: "T. Kingfisher" },
      {
        id: 376472,
        title: "The Library at Mount Char",
        author: "Scott Hawkins",
      },
      {
        id: 428338,
        title: "The Ten Thousand Doors of January",
        author: "Alix E. Harrow",
      },
      { id: 498604, title: "The Golem and the Jinni", author: "Helene Wecker" },
      { id: 313034, title: "Senlin Ascends", author: "Josiah Bancroft" },
      { id: 11855, title: "The Goblin Emperor", author: "Katherine Addison" },
      { id: 432215, title: "Tigana", author: "Guy Gavriel Kay" },
      { id: 118111, title: "Sabriel", author: "Garth Nix" },
      { id: 232764, title: "Daughter of Smoke & Bone", author: "Laini Taylor" },
      { id: 6153, title: "Red Sister", author: "Mark Lawrence" },
      {
        id: 428024,
        title: "The Priory of the Orange Tree",
        author: "Samantha Shannon",
      },
      { id: 98065, title: "The Cruel Prince", author: "Holly Black" },
      { id: 428353, title: "Mexican Gothic", author: "Silvia Moreno-Garcia" },
      { id: 196346, title: "The Way of Shadows", author: "Brent Weeks" },
      {
        id: 441036,
        title: "The Bear and the Nightingale",
        author: "Katherine Arden",
      },
      { id: 380187, title: "The Starless Sea", author: "Erin Morgenstern" },
    ],
  },
  {
    slug: "science-fiction",
    name: "Science Fiction",
    code: "SF",
    pitch: "Starships, AIs and near futures: the sci-fi everyone recommends.",
    books: [
      { id: 427578, title: "Project Hail Mary", author: "Andy Weir" },
      { id: 88639, title: "The Hunger Games", author: "Suzanne Collins" },
      { id: 292354, title: "The Martian", author: "Andy Weir" },
      { id: 26363, title: "Ready Player One", author: "Ernest Cline" },
      { id: 427473, title: "Red Rising", author: "Pierce Brown" },
      { id: 208339, title: "The Three-Body Problem", author: "Cixin Liu" },
      { id: 158268, title: "Ender's Game", author: "Orson Scott Card" },
      { id: 427971, title: "All Systems Red", author: "Martha Wells" },
      { id: 427621, title: "Leviathan Wakes", author: "James S. A. Corey" },
      { id: 57214, title: "Dark Matter", author: "Blake Crouch" },
      { id: 262039, title: "The Giver", author: "Lois Lowry" },
      { id: 313448, title: "Neuromancer", author: "William Gibson" },
      {
        id: 268150,
        title: "Do Androids Dream of Electric Sheep?",
        author: "Philip K. Dick",
      },
      { id: 9724, title: "Jurassic Park", author: "Michael Crichton" },
      { id: 260468, title: "Wool", author: "Hugh Howey" },
      { id: 427460, title: "Hyperion", author: "Dan Simmons" },
      { id: 427553, title: "Children of Time", author: "Adrian Tchaikovsky" },
      {
        id: 249097,
        title: "This Is How You Lose the Time War",
        author: "Amal El-Mohtar Max Gladstone",
      },
      {
        id: 427983,
        title: "We Are Legion (We Are Bob)",
        author: "Dennis E. Taylor",
      },
      { id: 192491, title: "Annihilation", author: "Jeff VanderMeer" },
      { id: 92854, title: "Snow Crash", author: "Neal Stephenson" },
      { id: 109009, title: "The Maze Runner", author: "James Dashner" },
      { id: 202782, title: "Recursion", author: "Blake Crouch" },
      { id: 309315, title: "Old Man's War", author: "John Scalzi" },
      { id: 240793, title: "A Wrinkle in Time", author: "Madeleine L'Engle" },
      {
        id: 748620,
        title: "The Long Way to a Small, Angry Planet",
        author: "Becky Chambers",
      },
      { id: 192946, title: "I, Robot", author: "Isaac Asimov" },
      { id: 69589, title: "The Time Machine", author: "H. G. Wells" },
      { id: 266607, title: "Klara and the Sun", author: "Kazuo Ishiguro" },
      { id: 109344, title: "Divergent", author: "Veronica Roth" },
      { id: 230671, title: "Kindred", author: "Octavia E. Butler" },
      {
        id: 374134,
        title: "2001: A Space Odyssey",
        author: "Arthur C. Clarke",
      },
      {
        id: 445011,
        title: "A Psalm for the Wild-Built",
        author: "Becky Chambers",
      },
      { id: 95034, title: "Ancillary Justice", author: "Ann Leckie" },
      {
        id: 455735,
        title: "There Is No Antimemetics Division",
        author: "qntm",
      },
      { id: 4720, title: "Rendezvous with Rama", author: "Arthur C. Clarke" },
      {
        id: 454688,
        title: "Sea of Tranquility",
        author: "Emily St. John Mandel",
      },
      { id: 308655, title: "Scythe", author: "Neal Shusterman" },
      {
        id: 748661,
        title: "Parable of the Sower",
        author: "Octavia E. Butler",
      },
      { id: 427749, title: "Skyward", author: "Brandon Sanderson" },
      { id: 335598, title: "The War of the Worlds", author: "H. G. Wells" },
      { id: 427389, title: "The Forever War", author: "Joe Haldeman" },
      {
        id: 94521,
        title: "Stories of Your Life and Others",
        author: "Ted Chiang",
      },
      { id: 379327, title: "Starship Troopers", author: "Robert A. Heinlein" },
      { id: 309809, title: "Cinder", author: "Marissa Meyer" },
      { id: 363651, title: "Altered Carbon", author: "Richard K. Morgan" },
      { id: 255573, title: "I Am Legend", author: "Richard Matheson" },
      { id: 20256, title: "The Player of Games", author: "Iain M. Banks" },
      { id: 267204, title: "The Dispossessed", author: "Ursula K. Le Guin" },
      { id: 202496, title: "Seveneves", author: "Neal Stephenson" },
      { id: 92482, title: "A Memory Called Empire", author: "Arkady Martine" },
      { id: 704, title: "The Andromeda Strain", author: "Michael Crichton" },
      { id: 428001, title: "Exhalation", author: "Ted Chiang" },
      { id: 372267, title: "Solaris", author: "Stanisław Lem" },
      { id: 445738, title: "Oryx and Crake", author: "Margaret Atwood" },
      { id: 427315, title: "Cat's Cradle", author: "Kurt Vonnegut" },
      { id: 111638, title: "Contact", author: "Carl Sagan" },
      { id: 384771, title: "Blindsight", author: "Peter Watts" },
      { id: 427536, title: "Illuminae", author: "Amie Kaufman Jay Kristoff" },
      { id: 261494, title: "Red Mars", author: "Kim Stanley Robinson" },
      {
        id: 443343,
        title: "The Ministry for the Future",
        author: "Kim Stanley Robinson",
      },
      {
        id: 361784,
        title: "A Canticle for Leibowitz",
        author: "Walter M. Miller Jr.",
      },
      {
        id: 350457,
        title: "Roadside Picnic",
        author: "Arkady Strugatsky Boris Strugatsky",
      },
      {
        id: 374771,
        title: "The Moon Is a Harsh Mistress",
        author: "Robert A. Heinlein",
      },
      { id: 427468, title: "A Fire Upon the Deep", author: "Vernor Vinge" },
      {
        id: 345034,
        title: "The First Fifteen Lives of Harry August",
        author: "Claire North",
      },
      { id: 96684, title: "Sleeping Giants", author: "Sylvain Neuvel" },
      {
        id: 186438,
        title: "The Calculating Stars",
        author: "Mary Robinette Kowal",
      },
      { id: 332660, title: "Revelation Space", author: "Alastair Reynolds" },
      { id: 131995, title: "The Sparrow", author: "Mary Doria Russell" },
      {
        id: 427359,
        title: "The Stars My Destination",
        author: "Alfred Bester",
      },
      { id: 97435, title: "Gateway", author: "Frederik Pohl" },
      { id: 427712, title: "Binti", author: "Nnedi Okorafor" },
      { id: 469442, title: "Mickey7", author: "Edward Ashton" },
      { title: "The Children of Men", author: "P.D. James" },
      { title: "Some Desperate Glory", author: "Emily Tesh" },
      { title: "Embassytown", author: "China Miéville" },
    ],
  },
  {
    slug: "contemporary-fiction",
    name: "Contemporary Fiction",
    code: "CF",
    pitch: "The novels people are actually reading and recommending now.",
    books: [
      {
        id: 479910,
        title: "Tomorrow, and Tomorrow, and Tomorrow",
        author: "Gabrielle Zevin",
      },
      {
        id: 340654,
        title: "The Seven Husbands of Evelyn Hugo",
        author: "Taylor Jenkins Reid",
      },
      {
        id: 447329,
        title: "Daisy Jones & The Six",
        author: "Taylor Jenkins Reid",
      },
      { id: 428018, title: "The Midnight Library", author: "Matt Haig" },
      { id: 428261, title: "Where the Crawdads Sing", author: "Delia Owens" },
      { id: 490300, title: "Lessons in Chemistry", author: "Bonnie Garmus" },
      { id: 61787, title: "Normal People", author: "Sally Rooney" },
      { id: 179241, title: "A Little Life", author: "Hanya Yanagihara" },
      { id: 71101, title: "The Kite Runner", author: "Khaled Hosseini" },
      {
        id: 375663,
        title: "A Thousand Splendid Suns",
        author: "Khaled Hosseini",
      },
      { id: 259662, title: "Life of Pi", author: "Yann Martel" },
      { id: 36087, title: "The Road", author: "Cormac McCarthy" },
      { id: 300042, title: "The Book Thief", author: "Markus Zusak" },
      {
        id: 478556,
        title: "All the Light We Cannot See",
        author: "Anthony Doerr",
      },
      { id: 127044, title: "Pachinko", author: "Min Jin Lee" },
      { id: 381936, title: "The Goldfinch", author: "Donna Tartt" },
      { id: 166849, title: "The Secret History", author: "Donna Tartt" },
      { id: 512106, title: "Demon Copperhead", author: "Barbara Kingsolver" },
      { id: 180646, title: "A Gentleman in Moscow", author: "Amor Towles" },
      { id: 382278, title: "Little Fires Everywhere", author: "Celeste Ng" },
      {
        id: 481892,
        title: "Remarkably Bright Creatures",
        author: "Shelby Van Pelt",
      },
      {
        id: 39920,
        title: "Eleanor Oliphant Is Completely Fine",
        author: "Gail Honeyman",
      },
      { id: 261931, title: "A Man Called Ove", author: "Fredrik Backman" },
      { id: 433405, title: "Anxious People", author: "Fredrik Backman" },
      { id: 590689, title: "Yellowface", author: "R.F. Kuang" },
      { id: 1145808, title: "Gone Girl", author: "Gillian Flynn" },
      { id: 187993, title: "The Silent Patient", author: "Alex Michaelides" },
      { id: 2974618, title: "Big Little Lies", author: "Liane Moriarty" },
      { id: 379422, title: "Me Before You", author: "Jojo Moyes" },
      { id: 197990, title: "The Fault in Our Stars", author: "John Green" },
      {
        id: 1162844,
        title: "The Perks of Being a Wallflower",
        author: "Stephen Chbosky",
      },
      { id: 454009, title: "Book Lovers", author: "Emily Henry" },
      {
        id: 381772,
        title: "Red, White & Royal Blue",
        author: "Casey McQuiston",
      },
      { id: 132314, title: "Never Let Me Go", author: "Kazuo Ishiguro" },
      { id: 332566, title: "Cloud Atlas", author: "David Mitchell" },
      { id: 427463, title: "Station Eleven", author: "Emily St. John Mandel" },
      { id: 207877, title: "Kafka on the Shore", author: "Haruki Murakami" },
      { id: 776952, title: "Norwegian Wood", author: "Haruki Murakami" },
      { id: 357003, title: "Convenience Store Woman", author: "Sayaka Murata" },
      { id: 443673, title: "The Vegetarian", author: "Han Kang" },
      { id: 1809, title: "My Brilliant Friend", author: "Elena Ferrante" },
      { id: 382102, title: "Americanah", author: "Chimamanda Ngozi Adichie" },
      { id: 51466, title: "Homegoing", author: "Yaa Gyasi" },
      { id: 430515, title: "The Nickel Boys", author: "Colson Whitehead" },
      { id: 1010023, title: "James", author: "Percival Everett" },
      { id: 167936, title: "The Vanishing Half", author: "Brit Bennett" },
      { id: 382550, title: "Room", author: "Emma Donoghue" },
      { id: 373226, title: "The Help", author: "Kathryn Stockett" },
      { id: 212769, title: "The Nightingale", author: "Kristin Hannah" },
      { id: 428411, title: "Hamnet", author: "Maggie O'Farrell" },
      { id: 243129, title: "The Overstory", author: "Richard Powers" },
      { id: 377416, title: "Lincoln in the Bardo", author: "George Saunders" },
      { id: 473744, title: "Small Things Like These", author: "Claire Keegan" },
      { id: 455027, title: "Trust", author: "Hernán Díaz" },
      { id: 1011167, title: "Martyr!", author: "Kaveh Akbar" },
      { id: 432357, title: "The Sympathizer", author: "Viet Thanh Nguyen" },
      { id: 434950, title: "Kim Jiyoung, Born 1982", author: "Cho Nam-Joo" },
      {
        id: 436167,
        title: "Before the Coffee Gets Cold",
        author: "Toshikazu Kawaguchi",
      },
      {
        id: 678815,
        title: "The Storied Life of A.J. Fikry",
        author: "Gabrielle Zevin",
      },
      {
        id: 382641,
        title: "The Curious Incident of the Dog in the Night-Time",
        author: "Mark Haddon",
      },
      {
        id: 437572,
        title: "The Thursday Murder Club",
        author: "Richard Osman",
      },
      {
        id: 375470,
        title: "The Shadow of the Wind",
        author: "Carlos Ruiz Zafón",
      },
      {
        id: 1218611,
        title: "The Girl with the Dragon Tattoo",
        author: "Stieg Larsson",
      },
      { id: 432760, title: "Verity", author: "Colleen Hoover" },
      { id: 379737, title: "It Ends With Us", author: "Colleen Hoover" },
      {
        id: 427835,
        title: "The Time Traveler’s Wife",
        author: "Audrey Niffenegger",
      },
      { id: 378039, title: "Atonement", author: "Ian McEwan" },
      { id: 182003, title: "The Girl on the Train", author: "Paula Hawkins" },
      { title: "White Teeth", author: "Zadie Smith" },
      { title: "The Hours", author: "Michael Cunningham" },
      { title: "Bel Canto", author: "Ann Patchett" },
      { title: "We Need to Talk About Kevin", author: "Lionel Shriver" },
    ],
  },
  {
    slug: "contemporary-nonfiction",
    name: "Contemporary Nonfiction",
    code: "NF",
    pitch: "True stories and big ideas worth the hype.",
    books: [
      {
        id: 428023,
        title:
          "Atomic habits: An Easy & Proven Way to Build Good Habits & Break Bad Ones",
        author: "James Clear",
      },
      {
        id: 375634,
        title: "Sapiens: A Brief History of Humankind",
        author: "Yuval Noah Harari",
      },
      { id: 467600, title: "I'm Glad My Mom Died", author: "Jennette McCurdy" },
      { id: 44186, title: "Educated: A Memoir", author: "Tara Westover" },
      {
        id: 378059,
        title:
          "Freakonomics: A Rogue Economist Explores the Hidden Side of Everything",
        author: "Steven D. Levitt Stephen J. Dubner",
      },
      { id: 374018, title: "Steve Jobs", author: "Walter Isaacson" },
      {
        id: 242841,
        title: "Thinking, Fast and Slow",
        author: "Daniel Kahneman",
      },
      {
        id: 66795,
        title: "Outliers: The Story of Success",
        author: "Malcolm Gladwell",
      },
      { id: 368611, title: "Into the Wild", author: "Jon Krakauer" },
      {
        id: 375699,
        title: "Born A Crime: Stories from a South African Childhood",
        author: "Trevor Noah",
      },
      {
        id: 385032,
        title: "A Short History of Nearly Everything",
        author: "Bill Bryson",
      },
      {
        id: 465017,
        title: "A Brief History of Time",
        author: "Stephen Hawking",
      },
      {
        id: 116827,
        title:
          "What If? Serious Scientific Answers to Absurd Hypothetical Questions",
        author: "Randall Munroe",
      },
      {
        id: 211614,
        title:
          "The Devil in the White City: Murder, Magic, and Madness at the Fair That Changed America",
        author: "Erik Larson",
      },
      { id: 305395, title: "Bossypants", author: "Tina Fey" },
      {
        id: 180214,
        title: "On Writing: A Memoir of the Craft",
        author: "Stephen King",
      },
      { id: 428211, title: "Crying in H Mart", author: "Michelle Zauner" },
      { id: 427347, title: "The Complete Maus", author: "Art Spiegelman" },
      { id: 431486, title: "The Psychology of Money", author: "Morgan Housel" },
      {
        id: 265529,
        title: "Kitchen Confidential: Adventures in the Culinary Underbelly",
        author: "Anthony Bourdain",
      },
      {
        id: 381825,
        title: "When Breath Becomes Air",
        author: "Paul Kalanithi",
      },
      {
        id: 385932,
        title: "Bad Blood: Secrets and Lies in a Silicon Valley Startup",
        author: "John Carreyrou",
      },
      { id: 337, title: "Becoming", author: "Michelle Obama" },
      {
        id: 817984,
        title:
          "Quiet : The Power of Introverts in a World That Can't Stop Talking",
        author: "Susan Cain",
      },
      {
        id: 32698,
        title: "Why We Sleep: Unlocking the Power of Sleep and Dreams",
        author: "Matthew Walker",
      },
      {
        id: 1162890,
        title: "Into Thin Air: A Personal Account of the Mt. Everest Disaster",
        author: "Jon Krakauer",
      },
      {
        id: 427797,
        title: "Mythos: The Greek Myths Retold",
        author: "Stephen Fry",
      },
      {
        id: 427440,
        title: "Guns, Germs, and Steel: The Fates of Human Societies",
        author: "Jared Diamond",
      },
      {
        id: 434558,
        title:
          "Killers of the Flower Moon: The Osage Murders and the Birth of the FBI",
        author: "David Grann",
      },
      {
        id: 383308,
        title: "Between the World and Me",
        author: "Ta-Nehisi Coates",
      },
      {
        id: 1577527,
        title:
          "Everything Is Tuberculosis: The History and Persistence of Our Deadliest Infection",
        author: "John Green",
      },
      {
        id: 706185,
        title: "The Wager: A Tale of Shipwreck, Mutiny and Murder",
        author: "David Grann",
      },
      {
        id: 132851,
        title: "Astrophysics for People in a Hurry",
        author: "Neil Degrasse Tyson",
      },
      { id: 198672, title: "Me Talk Pretty One Day", author: "David Sedaris" },
      {
        id: 427490,
        title: "The Anthropocene Reviewed: Essays on a human-centered planet",
        author: "John Green",
      },
      { id: 12666, title: "The Glass Castle", author: "Jeannette Walls" },
      {
        id: 510471,
        title: "The Immortal Life of Henrietta Lacks",
        author: "Rebecca Skloot",
      },
      {
        id: 427618,
        title: "Shoe Dog: A Memoir by the Creator of NIKE",
        author: "Phil Knight",
      },
      { id: 1832979, title: "Careless People", author: "Sarah Wynn-Williams" },
      { id: 172036, title: "Factfulness", author: "Hans Rosling" },
      {
        id: 358355,
        title:
          "The Body Keeps the Score: Brain, Mind, and Body in the Healing of Trauma",
        author: "Bessel Van Der Kolk",
      },
      {
        id: 52808,
        title: "Wild: From Lost to Found on the Pacific Crest Trail",
        author: "Cheryl Strayed",
      },
      { id: 427699, title: "Greenlights", author: "Matthew McConaughey" },
      {
        id: 173604,
        title:
          "I'll Be Gone in the Dark: One Woman's Obsessive Search for the Golden State Killer",
        author: "Michelle McNamara",
      },
      {
        id: 261377,
        title: "Persepolis: The Story of a Childhood",
        author: "Marjane Satrapi",
      },
      { id: 427572, title: "A Promised Land", author: "Barack Obama" },
      {
        id: 359527,
        title:
          "Unbroken: A World War II Story of Survival, Resilience, and Redemption",
        author: "Laura Hillenbrand",
      },
      {
        id: 460,
        title:
          "Say Nothing: A True Story of Murder and Memory in Northern Ireland",
        author: "Patrick Radden Keefe",
      },
      {
        id: 439667,
        title: "Empire of Pain: The Secret History of the Sackler Dynasty",
        author: "Patrick Radden Keefe",
      },
      {
        id: 427741,
        title:
          "Maybe You Should Talk to Someone: A Therapist, Her Therapist, and Our Lives Revealed",
        author: "Lori Gottlieb",
      },
      {
        id: 60003,
        title:
          "Hyperbole and a Half: Unfortunate Situations, Flawed Coping Mechanisms, Mayhem, and Other Things That Happened",
        author: "Allie Brosh",
      },
      {
        id: 112005,
        title: "Stiff: The Curious Lives of Human Cadavers",
        author: "Mary Roach",
      },
      {
        id: 38572,
        title: "This is Going to Hurt: Secret Diaries of a Junior Doctor",
        author: "Adam Kay",
      },
      {
        id: 267674,
        title:
          "Braiding Sweetgrass: Indigenous Wisdom, Scientific Knowledge, and the Teachings of Plants",
        author: "Robin Wall Kimmerer",
      },
      {
        id: 49604,
        title: "The Omnivore's Dilemma: A Natural History of Four Meals",
        author: "Michael Pollan",
      },
      {
        id: 434019,
        title: "The Big Short: Inside the Doomsday Machine",
        author: "Michael Lewis",
      },
      {
        id: 378776,
        title: "Range: Why Generalists Triumph in a Specialized World",
        author: "David Epstein",
      },
      {
        id: 436612,
        title: "In the Dream House",
        author: "Carmen Maria Machado",
      },
      {
        id: 791832,
        title: "The Storyteller: Tales of Life and Music",
        author: "Dave Grohl",
      },
      { id: 376077, title: "Just Kids", author: "Patti Smith" },
      {
        id: 261915,
        title: "Being Mortal: Medicine and What Matters in the End",
        author: "Atul Gawande",
      },
      {
        id: 1178961,
        title:
          "The Anxious Generation: How the Great Rewiring of Childhood is Causing an Epidemic of Mental Illness",
        author: "Jonathan Haidt",
      },
      {
        id: 427444,
        title: "Four Thousand Weeks: Time and How to Use It",
        author: "Oliver Burkeman",
      },
      {
        id: 7527,
        title: "Algorithms to Live By: The Computer Science of Human Decisions",
        author: "Brian Christian Tom Griffiths",
      },
      {
        id: 428153,
        title:
          "Surely You're Joking, Mr. Feynman!: Adventures of a Curious Character",
        author: "Richard P. Feynman",
      },
      {
        id: 799527,
        title:
          "Born to Run: A Hidden Tribe, Superathletes, and the Greatest Race the World Has Never Seen",
        author: "Christopher McDougall",
      },
      { title: "Hidden Figures", author: "Margot Lee Shetterly" },
      { title: "The Emperor of All Maladies", author: "Siddhartha Mukherjee" },
      { title: "The Warmth of Other Suns", author: "Isabel Wilkerson" },
    ],
  },
  {
    slug: "classics",
    name: "Classics",
    code: "CL",
    pitch: "The books everyone means to read, and the ones they should.",
    books: [
      { id: 379760, title: "1984", author: "George Orwell" },
      { id: 356467, title: "Animal Farm", author: "George Orwell" },
      { id: 377193, title: "The Great Gatsby", author: "F. Scott Fitzgerald" },
      { id: 149361, title: "To Kill A Mockingbird", author: "Harper Lee" },
      { id: 381379, title: "The Catcher in the Rye", author: "J. D. Salinger" },
      {
        id: 115005,
        title: "The Little Prince",
        author: "Antoine De Saint-Exupéry",
      },
      { id: 379647, title: "Pride and Prejudice", author: "Jane Austen" },
      { id: 252646, title: "Persuasion", author: "Jane Austen" },
      { id: 378949, title: "Of Mice and Men", author: "John Steinbeck" },
      { id: 338117, title: "East of Eden", author: "John Steinbeck" },
      { id: 431713, title: "The Metamorphosis", author: "Franz Kafka" },
      { id: 266084, title: "The Stranger", author: "Albert Camus" },
      {
        id: 436692,
        title: "The Picture of Dorian Gray",
        author: "Oscar Wilde",
      },
      { id: 374328, title: "Brave New World", author: "Aldous Huxley" },
      { id: 375938, title: "Fahrenheit 451", author: "Ray Bradbury" },
      { id: 374481, title: "Lord of the Flies", author: "William Golding" },
      {
        id: 122240,
        title:
          "Slaughterhouse-Five, or The Children's Crusade: A Duty-Dance with Death",
        author: "Kurt Vonnegut",
      },
      { id: 377799, title: "The Handmaid’s Tale", author: "Margaret Atwood" },
      { id: 28722, title: "Frankenstein", author: "Mary Shelley" },
      { id: 428657, title: "Dracula", author: "Bram Stoker" },
      {
        id: 469783,
        title: "Crime and Punishment",
        author: "Fyodor Dostoevsky",
      },
      {
        id: 212258,
        title: "The Brothers Karamazov",
        author: "Fyodor Dostoevsky",
      },
      { id: 386401, title: "Wuthering Heights", author: "Emily Brontë" },
      { id: 386180, title: "Jane Eyre", author: "Charlotte Brontë" },
      { id: 377036, title: "The Odyssey", author: "Homer" },
      {
        id: 473869,
        title: "The Count of Monte Cristo",
        author: "Alexandre Dumas",
      },
      {
        id: 762271,
        title: "One Hundred Years of Solitude",
        author: "Gabriel García Márquez",
      },
      { id: 75637, title: "Siddhartha", author: "Hermann Hesse" },
      { id: 70825, title: "Catch-22", author: "Joseph Heller" },
      { id: 374551, title: "Little Women", author: "Louisa May Alcott" },
      { id: 342142, title: "The Bell Jar", author: "Sylvia Plath" },
      { id: 1788666, title: "Moby Dick", author: "Herman Melville" },
      { id: 376783, title: "Anna Karenina", author: "Leo Tolstoy" },
      { id: 370972, title: "Les Misérables", author: "Victor Hugo" },
      { id: 374373, title: "Beloved", author: "Toni Morrison" },
      { id: 207939, title: "Things Fall Apart", author: "Chinua Achebe" },
      { id: 166182, title: "The Color Purple", author: "Alice Walker" },
      {
        id: 28073,
        title: "Their Eyes Were Watching God",
        author: "Zora Neale Hurston",
      },
      { id: 261317, title: "Invisible Man", author: "Ralph Ellison" },
      { id: 431113, title: "Giovanni's Room", author: "James Baldwin" },
      {
        id: 2459845,
        title: "The Hobbit, or There and Back Again",
        author: "J.R.R. Tolkien",
      },
      {
        id: 139773,
        title: "The Fellowship of the Ring",
        author: "J.R.R. Tolkien",
      },
      { id: 312460, title: "Dune", author: "Frank Herbert" },
      {
        id: 429356,
        title: "The Lion, the Witch and the Wardrobe",
        author: "C. S. Lewis",
      },
      {
        id: 427401,
        title: "A Wizard of Earthsea",
        author: "Ursula K. Le Guin",
      },
      {
        id: 377842,
        title: "The Left Hand of Darkness",
        author: "Ursula K. Le Guin",
      },
      { id: 188628, title: "Foundation", author: "Isaac Asimov" },
      { id: 263530, title: "Rebecca", author: "Daphne Du Maurier" },
      {
        id: 2008536,
        title: "And Then There Were None",
        author: "Agatha Christie",
      },
      {
        id: 377309,
        title: "The Hound of the Baskervilles",
        author: "Arthur Conan Doyle",
      },
      {
        id: 71005,
        title: "The Haunting of Hill House",
        author: "Shirley Jackson",
      },
      {
        id: 473854,
        title: "The Master and Margarita",
        author: "Mikhail Bulgakov",
      },
      { id: 375422, title: "Stoner", author: "John Williams" },
      { id: 469437, title: "The Diary of a Young Girl", author: "Anne Frank" },
      { id: 35078, title: "Night", author: "Elie Wiesel" },
      {
        id: 495645,
        title: "Man's Search for Meaning",
        author: "Viktor E. Frankl",
      },
      { id: 157096, title: "Meditations", author: "Marcus Aurelius" },
      { id: 480139, title: "Flowers for Algernon", author: "Daniel Keyes" },
      {
        id: 320781,
        title: "One Flew Over the Cuckoo's Nest",
        author: "Ken Kesey",
      },
      {
        id: 748391,
        title: "Don Quixote",
        author: "Miguel De Cervantes Saavedra",
      },
      { id: 383866, title: "Great Expectations", author: "Charles Dickens" },
      { id: 429559, title: "In Cold Blood", author: "Truman Capote" },
      {
        id: 2459793,
        title: "The Old Man and the Sea",
        author: "Ernest Hemingway",
      },
      {
        id: 427798,
        title: "The Hitchhiker's Guide to the Galaxy",
        author: "Douglas Adams",
      },
      { title: "Middlemarch", author: "George Eliot" },
      { title: "Song of Solomon", author: "Toni Morrison" },
      { title: "Native Son", author: "Richard Wright" },
      { title: "The Age of Innocence", author: "Edith Wharton" },
      { title: "The Talented Mr. Ripley", author: "Patricia Highsmith" },
      { title: "The Maltese Falcon", author: "Dashiell Hammett" },
      { title: "The Woman in White", author: "Wilkie Collins" },
      { title: "Rosemary's Baby", author: "Ira Levin" },
    ],
  },
];

export const SET_SLUGS = SETS.map((s) => s.slug);

export function setBySlug(slug: string): SetSpec | undefined {
  return SETS.find((s) => s.slug === slug);
}
