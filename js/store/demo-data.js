// Sample content for preview mode only. Nothing here is used on the live site.

const H = 3600e3;
const D = 24 * H;
const ago = ms => new Date(Date.now() - ms).toISOString();

const people = [
  { id: 'u-owner', email: 'juloodh@example.com', display_name: 'Muhammad Juloodh', role: 'owner', can_publish: true,
    bio: 'Writes about the environment, faith, ethics and everyday knowledge.', avatar_url: null, title: 'Writer and founder', location: 'Addu City', website: '', vis_location: 'profile', created_at: ago(400 * D) },
  { id: 'u-editor', email: 'aisha@example.com', display_name: 'Aisha Rasheed', role: 'editor', can_publish: true,
    bio: 'Edits stories and keeps the news section up to date.', avatar_url: null, title: 'Editor', location: '', website: '', created_at: ago(200 * D) },
  { id: 'u-writer', email: 'hassan@example.com', display_name: 'Hassan Ibrahim', role: 'writer', can_publish: false,
    bio: 'Writes practical advice and general knowledge pieces.', avatar_url: null, title: 'Guest writer', location: '', website: '', created_at: ago(90 * D) },
];

const sections = [
  ['s-break', 'breaking-news', 'Breaking news', 'އަވަސް ޚަބަރު', 'What is happening right now.', 'މިވަގުތު ހިނގަމުންދާ ކަންކަން.', '#d8342c'],
  ['s-env', 'environment', 'Environment', 'ތިމާވެށި', 'Our islands, our ocean and our planet.', 'އަހަރެމެންގެ ރަށްތަކާއި، ކަނޑާއި، ދުނިޔެ.', '#2c8a57'],
  ['s-rel', 'religion', 'Religion', 'ދީން', 'Faith, reflection and understanding.', 'އީމާންތެރިކަމާއި، ފިކުރާއި، ދެނެގަތުން.', '#3b46a8'],
  ['s-eth', 'ethics', 'Ethics', 'އަޚްލާޤު', 'Values and how we treat each other.', 'އަގުތަކާއި، އެކަކު އަނެކަކާ މުޢާމަލާތްކުރާ ގޮތް.', '#8b3a78'],
  ['s-gk', 'general-knowledge', 'General knowledge', 'ޢާންމު މަޢުލޫމާތު', 'Useful things worth knowing.', 'ދެނެގަތުމަށް ބޭނުންތެރި ކަންކަން.', '#1a6fa8'],
  ['s-adv', 'advice', 'Advice', 'ނަޞޭޙަތް', 'Practical guidance for everyday life.', 'ކޮންމެ ދުވަހަކު ބޭނުންވާ ލަފާ.', '#c46a12'],
].map(([id, slug, name_en, name_dv, description_en, description_dv, color], position) =>
  ({ id, slug, name_en, name_dv, description_en, description_dv, color, position, in_menu: true }));

const posts = [
  {
    id: 'p1', slug: 'why-our-coral-reefs-need-a-quiet-year', section_id: 's-env', author_id: 'u-owner', when: 5 * H, featured: true,
    views: 1240, likes: 86, tags: ['reefs', 'ocean'],
    title: 'Why our coral reefs need a quiet year',
    excerpt: 'Reefs protect our islands, feed our families and draw visitors from around the world. A little less pressure for one year could help them recover.',
    body: `<p>Every island in the Maldives sits on a reef. The reef breaks the waves before they reach the shore, it shelters the fish we eat, and it builds the white sand our children play on. When the reef is healthy, the island is safer.</p>
<h2>What stresses a reef</h2>
<p>Corals are living animals. Warm water makes them push out the tiny algae that give them food and colour, and they turn white. This is called bleaching. A bleached coral is not dead yet, but it is hungry and weak.</p>
<p>Warm seas are not the only pressure. Anchors, careless snorkelling, waste water and building work close to the reef all add up.</p>
<h2>What a quiet year means</h2>
<ul><li>Anchoring on sand or at moorings instead of on coral.</li><li>Keeping fins off the reef and never standing on it.</li><li>Telling the island council when waste water reaches the lagoon.</li></ul>
<blockquote><p>A reef that is left alone for a while can surprise us with how quickly it comes back.</p></blockquote>
<h2>Small steps, shared by many</h2>
<p>None of these steps is hard. What matters is that many of us take them at the same time. If you dive, fish or run a boat, you already know the reef better than most. Share what you know with the next person.</p>`,
  },
  {
    id: 'p2', slug: 'sample-beach-clean-up-moved-to-saturday', section_id: 's-break', author_id: 'u-editor', when: 2 * H, breaking: true,
    views: 410, likes: 12, tags: ['community'],
    title: 'Sample story: community beach clean-up moved to Saturday',
    excerpt: 'The clean-up planned for Friday morning will now take place on Saturday at 7 AM because of the weather.',
    body: `<p>This is a sample breaking story to show how the news ticker works. The community beach clean-up planned for Friday will now take place on Saturday at 7 AM.</p>
<p>To join, call the organisers on 777 1234 or write to cleanup@example.com.</p>
<p>Volunteers are asked to bring gloves and a water bottle. Bags will be handed out at the meeting point.</p>`,
  },
  {
    id: 'p3', slug: 'sample-new-reading-corner-opens-at-the-island-library', section_id: 's-break', author_id: 'u-editor', when: 20 * H, breaking: true,
    views: 260, likes: 19, tags: ['reading', 'community'],
    title: 'Sample story: new reading corner opens at the island library',
    excerpt: 'A quiet corner with large-print and audio books is now open every afternoon.',
    body: `<p>This is a sample news story. A new reading corner with large-print books and audio books is now open at the island library every afternoon from 3 PM.</p>
<p>The corner also has a table where children can read with their parents.</p>`,
  },
  {
    id: 'p4', slug: 'finding-calm-in-the-five-daily-prayers', section_id: 's-rel', author_id: 'u-owner', when: 1 * D, views: 980, likes: 120, tags: ['prayer', 'reflection'],
    title: 'Finding calm in the five daily prayers',
    excerpt: 'Five pauses spread across the day give us a rhythm that busy life often takes away.',
    body: `<p>Our days are full of messages, deadlines and noise. The five daily prayers give us five pauses, spread from dawn to night, where we step away from all of it.</p>
<h2>A rhythm for the whole day</h2>
<p>Because the prayers are tied to the movement of the sun, they follow the natural shape of the day. Dawn, noon, afternoon, sunset and night each bring their own mood.</p>
<h2>Being present</h2>
<p>Many people find it helps to arrive a minute early, sit quietly, and leave the phone in another room. The prayer then becomes a real break, not one more task to finish.</p>
<p>Calm is not something we find once. It is something we return to, again and again.</p>`,
  },
  {
    id: 'p5', slug: 'honesty-when-nobody-is-watching', section_id: 's-eth', author_id: 'u-owner', when: 2 * D, views: 640, likes: 58, tags: ['honesty', 'character'],
    title: 'Honesty when nobody is watching',
    excerpt: 'The real test of honesty is the small choice that no one else will ever know about.',
    body: `<p>It is easy to be honest when someone is watching. The real test is the small choice that nobody will ever see: the extra change from a shopkeeper, the mistake at work that could quietly be hidden.</p>
<h2>Why small things matter</h2>
<p>Trust is built from small moments. People who are honest in small things are trusted with big ones.</p>
<h2>Teaching by example</h2>
<p>Children learn honesty less from what we say and more from what we do. When they see us return the extra change, they learn more than any lesson could teach.</p>`,
  },
  {
    id: 'p6', slug: 'how-the-monsoon-shapes-life-in-the-maldives', section_id: 's-gk', author_id: 'u-writer', when: 3 * D, views: 1520, likes: 97, tags: ['weather', 'islands'],
    title: 'How the monsoon shapes life in the Maldives',
    excerpt: 'Two monsoons, Hulhangu and Iruvai, set the rhythm of fishing, travel and farming across the atolls.',
    body: `<p>The Maldives has two monsoon seasons. The southwest monsoon, called Hulhangu, brings wind and rain for much of the middle of the year. The northeast monsoon, called Iruvai, brings drier, calmer weather around the start of the year.</p>
<h2>Fishing and travel</h2>
<p>For generations, fishermen have planned their trips around the monsoon winds. Sea crossings between atolls are easier in the calm months.</p>
<h2>Farming and water</h2>
<p>The rains of Hulhangu fill water tanks and help island gardens grow. Families plan planting around them.</p>
<h2>A calendar written by the wind</h2>
<p>Traditional Maldivian calendars divided the year into periods called nakaiy, based on the stars and the weather. Many older people still use them to talk about the seasons.</p>`,
  },
  {
    id: 'p7', slug: 'a-calmer-morning-in-ten-minutes', section_id: 's-adv', author_id: 'u-writer', when: 4 * D, views: 870, likes: 64, tags: ['habits', 'wellbeing'],
    title: 'A calmer morning in ten minutes',
    excerpt: 'Three small habits before you open your phone can change how the whole day feels.',
    body: `<p>How we spend the first ten minutes of the morning often decides how the rest of the day feels.</p>
<h2>Three small habits</h2>
<ol><li>Drink a glass of water before you look at your phone.</li><li>Write down the three most important things for today.</li><li>Step outside for a few minutes of fresh air and light.</li></ol>
<p>None of these takes long. Done every day, they add up to a calmer start.</p>`,
  },
  {
    id: 'p8', slug: 'five-simple-ways-to-cut-plastic-at-home', section_id: 's-env', author_id: 'u-editor', when: 6 * D, views: 730, likes: 41, tags: ['plastic', 'home'],
    title: 'Five simple ways to cut plastic at home',
    excerpt: 'Most of the plastic we throw away comes from a few everyday habits. Changing them is easier than it sounds.',
    body: `<p>Most of the plastic that leaves our homes comes from a handful of everyday habits.</p>
<ul><li>Keep a cloth bag by the door for shopping.</li><li>Refill one water bottle instead of buying new ones.</li><li>Buy rice, flour and sugar in larger packs.</li><li>Say no to straws and spoons you do not need.</li><li>Use glass jars to store food.</li></ul>
<p>Start with one habit this week. Next week, add another.</p>`,
  },
  {
    id: 'p9', slug: 'what-makes-the-coconut-palm-so-useful', section_id: 's-gk', author_id: 'u-owner', when: 8 * D, views: 590, likes: 33, tags: ['nature', 'heritage'],
    title: 'What makes the coconut palm so useful',
    excerpt: 'From roof thatch to rope to food, almost every part of the coconut palm has a use on the islands.',
    body: `<p>The coconut palm is the national tree of the Maldives, and it is easy to see why. Almost every part of it has a use.</p>
<h2>From leaves to rope</h2>
<p>Woven leaves were used for roofs and walls. The husk was turned into coir rope, which held traditional boats together.</p>
<h2>Food and drink</h2>
<p>Young coconuts give fresh water, and grated coconut is part of many of our everyday dishes.</p>`,
  },
  {
    id: 'p10', slug: 'how-to-write-when-you-have-no-idea-where-to-start', section_id: 's-adv', author_id: 'u-owner', when: 10 * D, views: 450, likes: 29, tags: ['writing'],
    title: 'How to write when you have no idea where to start',
    excerpt: 'Start with one honest sentence. The rest follows more easily than you think.',
    body: `<p>The blank page is the hardest part of writing. The trick is to stop waiting for the perfect first line.</p>
<h2>Write one true sentence</h2>
<p>Write one sentence that you believe is true about your subject. Then write the next one.</p>
<h2>Fix it later</h2>
<p>A rough draft that exists is better than a perfect one that does not. You can always improve it tomorrow.</p>`,
  },
  {
    id: 'p11', slug: 'kandu-saafukoh-beleheyttumakee-aharemenge-zimmaaeh', section_id: 's-env', author_id: 'u-owner', when: 30 * H, lang: 'dv', views: 820, likes: 75, tags: ['ކަނޑު'],
    title: 'ކަނޑު ސާފުކޮށް ބެލެހެއްޓުމަކީ އަހަރެމެންގެ ޒިންމާއެއް',
    excerpt: 'ދިވެހިރާއްޖެއަކީ ކަނޑާ ގުޅިފައިވާ ޤައުމެކެވެ. ކުޑަ ބަދަލުތަކަކުން ކަނޑު ސާފުކޮށް ދެމެހެއްޓޭނެއެވެ.',
    body: `<p>ދިވެހިރާއްޖެއަކީ ކަނޑާ ގުޅިފައިވާ ޤައުމެކެވެ. އަހަރެމެންގެ ކާނާއާއި، ދަތުރުފަތުރާއި، ގިނަ ބަޔަކު ރުޒުގު ހޯދަނީ ވެސް ކަނޑުންނެވެ.</p>
<p>ނަމަވެސް ކޮންމެ ދުވަހަކު ވެސް ގިނަ މިންވަރަކަށް ޕްލާސްޓިކް ކުނި ކަނޑަށް ވައްޓާލެވެއެވެ. މި ކުނިން ފަރުތަކަށާއި ކަނޑުގެ ދިރޭތަކެއްޗަށް ބޮޑެތި ގެއްލުންތައް ލިބެއެވެ.</p>
<h2>ކުޑަ ބަދަލުތަކުން ބޮޑު ފަރަގެއް</h2>
<ul><li>ފިހާރައަށް ދާއިރު އަނބުރާ ބޭނުންކުރެވޭ ދަބަހެއް ގެންދިއުން.</li><li>ފެން ފުޅިއެއް އަބަދު އަތުގައި ބެހެއްޓުން.</li><li>ކުނި ކަނޑަށް ނޫން، ކުނި ގޯނިއަށް އެއްލުން.</li></ul>
<p>ކޮންމެ މީހަކު ކުޑަ ބަދަލެއް ގެނައުމުން، އަހަރެމެންގެ ކަނޑު އަންނަ ޖީލުތަކަށް ސާފުކޮށް ދޫކޮށްލެވޭނެއެވެ.</p>`,
  },
  {
    id: 'p12', slug: 'hendhunu-vagutha-faidhaahuri-gotheh', section_id: 's-adv', author_id: 'u-owner', when: 5 * D, lang: 'dv', views: 510, likes: 40, tags: ['އާދަ'],
    title: 'ހެނދުނު ވަގުތު ފައިދާހުރި ގޮތެއްގައި ބޭނުންކުރުން',
    excerpt: 'ދުވަހުގެ ފެށުން ރަނގަޅުވުމުން މުޅި ދުވަހު ވެސް ހިތްހަމަޖެހުމާއެކު މަސައްކަތްކުރެވެއެވެ.',
    body: `<p>ދުވަހުގެ ފެށުން ރަނގަޅުވުމުން މުޅި ދުވަހު ވެސް ހިތްހަމަޖެހުމާއެކު މަސައްކަތްކުރެވެއެވެ.</p>
<h2>ފަސޭހަ ތިން ލަފާ</h2>
<ol><li>ފޯނަށް ބެލުމުގެ ކުރިން ފެން ތައްޓެއް ބޯށެވެ.</li><li>ދުވަހުގެ އެންމެ މުހިންމު ތިން މަސައްކަތް ލިޔެލާށެވެ.</li><li>ފަސް މިނެޓު ވަރަށް ބޭރަށް ނުކުމެ ހިނގާލާށެވެ.</li></ol>
<p>މި ކުޑަ އާދަތައް ކޮންމެ ދުވަހަކު ކުރުމުން، މަޑުމަޑުން ހެނދުނަކީ ލޯބިވާ ވަގުތަކަށް ވާނެއެވެ.</p>`,
  },
  {
    id: 'p13', slug: 'thedhuverikamuge-agu', section_id: 's-eth', author_id: 'u-owner', when: 7 * D, lang: 'dv', views: 380, likes: 36, tags: ['ތެދުވެރިކަން'],
    title: 'ތެދުވެރިކަމުގެ އަގު',
    excerpt: 'އެކަކުވެސް ނުދެކޭ ހިނދުގައި ތެދުވެރިވުމަކީ ހަޤީޤީ ތެދުވެރިކަމެވެ.',
    body: `<p>ތެދުވެރިކަމަކީ މީހުންގެ މެދުގައި އިތުބާރު ބިނާވާ ބިންގާއެވެ.</p>
<p>އެކަކުވެސް ނުދެކޭ ހިނދުގައި ތެދުވެރިވުމަކީ ހަޤީޤީ ތެދުވެރިކަމެވެ. ކުޑަކުޑަ ކަންކަމުގައި ތެދުވެރިވާ މީހާއަށް ބޮޑެތި ކަންކަމުގައި ވެސް އިތުބާރުކުރެވެއެވެ.</p>
<blockquote><p>ތެދު ބުނުމަކީ ބައެއް ފަހަރު ދަތި ކަމެކެވެ. ނަމަވެސް އޭގެ ނަތީޖާއަކީ ހިތުގެ ހަމަޖެހުމެވެ.</p></blockquote>
<p>އަހަރެމެންގެ ދަރިންނަށް ތެދުވެރިކަން ދަސްކޮށްދެވޭނީ ބަސްތަކުން ނޫން، އަހަރެމެންގެ ޢަމަލުތަކުންނެވެ.</p>`,
  },
  {
    id: 'p14', slug: 'planting-shade-trees-before-the-rains', section_id: 's-env', author_id: 'u-owner', when: -2 * D, views: 0, likes: 0, tags: ['trees'],
    title: 'Planting shade trees before the rains',
    excerpt: 'A scheduled post: it appears on the site by itself in two days.',
    body: '<p>This article is scheduled. Visitors cannot see it yet, and it will appear on the site by itself at the set time.</p>',
  },
  {
    id: 'p15', slug: 'notes-on-everyday-kindness', section_id: 's-rel', author_id: 'u-owner', when: 0, status: 'draft', views: 0, likes: 0, tags: [],
    title: 'Notes on everyday kindness',
    excerpt: '',
    body: '<p>A draft that is still being written. Drafts save by themselves while you type.</p>',
  },
  {
    id: 'p16', slug: 'how-to-keep-a-water-tank-clean', section_id: 's-adv', author_id: 'u-writer', when: 0, status: 'review', views: 0, likes: 0, tags: ['home'],
    title: 'How to keep a rainwater tank clean',
    excerpt: 'Sent for review by a writer who cannot publish on their own.',
    body: '<p>Rainwater tanks need a simple clean every few months. This draft is waiting for an editor to review and publish it.</p>',
  },
];

function words(html) { return html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length; }

export function sampleData() {
  return {
    settings: {
      id: 1, site_name: 'Juloodh', default_lang: 'en', telegram_on: true, viber_on: true, push_on: true, assistant_name: '', logo_url: null, contact_email: 'hello@example.com', contact_phone: '+960 777 1234',
      tagline_en: 'Thoughts, knowledge and news from the islands',
      tagline_dv: 'ރަށްތަކުން ފިކުރާއި، މަޢުލޫމާތާއި، ޚަބަރު',
      about_en: 'A personal space where Muhammad Juloodh writes about the environment, faith, ethics, everyday knowledge and the news that matters.',
      about_dv: 'މިއީ މުޙައްމަދު ޖުލޫދު، ތިމާވެށްޓާއި، ދީނާއި، އަޚްލާޤާއި، ޢާންމު މަޢުލޫމާތާއި، މުހިންމު ޚަބަރުތަކާ ބެހޭގޮތުން ލިޔުއްވާ ތަނެވެ.',
      social: { facebook: 'https://facebook.com', x: 'https://x.com', instagram: 'https://instagram.com', youtube: 'https://youtube.com', telegram: 'https://t.me' },
    },
    people: structuredClone(people),
    sections: structuredClone(sections),
    pages: [
      { id: 'pg-about', slug: 'about', title: 'About', title_dv: 'ތައާރަފު', published: true, in_menu: true, in_footer: true, position: 0, cover_url: null, cover_alt: '', updated_at: ago(30 * D),
        body: '<p>This website is a home for writing about the things that matter in daily life: the islands and the ocean around them, faith and reflection, how we treat each other, useful knowledge, and the news.</p><h2>Who writes here</h2><p>Most articles are written by Muhammad Juloodh. Guest writers are invited from time to time.</p><h2>Built for everyone</h2><p>Every page works with screen readers and keyboards, and every article can be read aloud. Text size, contrast and motion can be changed from the reading settings button at the top of every page.</p>',
        body_dv: '<p>މި ވެބްސައިޓަކީ ދުވަހުން ދުވަހަށް މުހިންމު ކަންކަމާ ބެހޭގޮތުން ލިޔާ ތަނެކެވެ: ރަށްތަކާއި އެ ރަށްތައް ވަށައިގެންވާ ކަނޑު، ދީނާއި ފިކުރު، އެކަކު އަނެކަކާ މުޢާމަލާތްކުރާ ގޮތް، ބޭނުންތެރި މަޢުލޫމާތާއި ޚަބަރު.</p><h2>މިތާ ލިޔަނީ ކާކު؟</h2><p>ގިނަ ލިޔުންތައް ލިޔުއްވަނީ މުޙައްމަދު ޖުލޫދެވެ. ފަހަރުގައި އެހެން ލިޔުންތެރިން ވެސް ދައުވަތު ދެވޭނެއެވެ.</p><h2>އެންމެންނަށް ބޭނުންކުރެވޭ ގޮތަށް</h2><p>ހުރިހާ ސަފްޙާއެއް ސްކްރީން ރީޑަރާއި ކީބޯޑުން ބޭނުންކުރެވޭނެއެވެ. ކޮންމެ ލިޔުމެއް އަޑުން ކިޔައިދެވޭނެއެވެ. އަކުރުގެ ބޮޑުމިނާއި، ކޮންޓްރާސްޓާއި، ހަރަކާތްތައް ކޮންމެ ސަފްޙާއެއްގެ މަތީގައިވާ ކިޔުމުގެ ސެޓިންގްސް ފިތުން ބަދަލުކުރެވޭނެއެވެ.</p>' },
      { id: 'pg-contact', slug: 'contact', title: 'Contact', title_dv: 'ގުޅުއްވުމަށް', published: true, in_menu: false, in_footer: true, position: 1, cover_url: null, cover_alt: '', updated_at: ago(30 * D),
        body: '<p>Have a story idea, a correction or a question? Write to hello@example.com. Every message is read.</p>',
        body_dv: '<p>ލިޔުމަށް ޚިޔާލެއް، ރަނގަޅުކުރަންޖެހޭ ކަމެއް ނުވަތަ ސުވާލެއް އެބަ އޮތްތޯ؟ hello@example.com އަށް ލިޔުއްވާ. ކޮންމެ މެސެޖެއް ކިޔާނަމެވެ.</p>' },
    ],
    posts: posts.map(p => ({
      id: p.id, slug: p.slug, title: p.title, excerpt: p.excerpt, body: p.body,
      body_text: p.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      cover_url: null, cover_alt: '', section_id: p.section_id, author_id: p.author_id,
      status: p.status || 'published', published_at: p.status ? null : ago(p.when), lang: p.lang || 'en',
      tags: p.tags, is_breaking: !!p.breaking, is_featured: !!p.featured,
      reading_minutes: Math.max(1, Math.round(words(p.body) / 200)), views: p.views, likes: p.likes,
      created_at: ago(Math.max(p.when, 0) + H), updated_at: ago(Math.max(p.when, 0)),
    })),
    comments: [
      { id: 'c1', post_id: 'p1', author_name: 'Mariyam', body: 'Thank you for this. We stopped anchoring on the reef near our island last year and the fish came back.', status: 'approved', created_at: ago(3 * H) },
      { id: 'c2', post_id: 'p1', author_name: 'Ibrahim', body: 'Could you write more about bleaching and what divers can do?', status: 'approved', created_at: ago(2 * H) },
      { id: 'c3', post_id: 'p6', author_name: 'Visitor', body: 'Very clear explanation of the two monsoons.', status: 'pending', created_at: ago(1 * H) },
      { id: 'c4', post_id: 'p4', author_name: 'Fathimath', body: 'Beautiful reminder, thank you.', status: 'pending', created_at: ago(40 * 60e3) },
    ],
    daily: Array.from({ length: 14 }, (_, i) => ({ day: new Date(Date.now() - (13 - i) * D).toISOString().slice(0, 10), views: Math.round(180 + 120 * Math.sin(i / 2) + i * 18) })),
  };
}
