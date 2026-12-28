// Every message of the Telegram writing bot, in English and Dhivehi. Each
// writer picks the language with the language button. Words in {curly
// brackets} are filled in by the bot.
export const B = {
  welcome_stranger: [
    'Hello! This bot is for writers of the Juloodh website. To link your account, open the Studio on the website, go to My profile and tap Link Telegram.',
    'އައްސަލާމު ޢަލައިކުމް! މި ބޮޓަކީ ޖުލޫދު ވެބްސައިޓުގެ ލިޔުންތެރިންނަށް ހަދާފައިވާ ބޮޓެކެވެ. އެކައުންޓް ގުޅުއްވުމަށް ވެބްސައިޓުގެ ސްޓޫޑިއޯ ހުޅުއްވާ، އަހަރެންގެ ޕްރޮފައިލަށް ގޮސް، ޓެލެގްރާމް ގުޅުވާ އަށް ފިއްތަވާ.',
  ],
  bad_code: [
    'That link code is not valid or has expired. Make a new one in My profile on the website.',
    'މި ކޯޑު ރަނގަޅެއް ނޫން، ނުވަތަ މުއްދަތު ހަމަވެއްޖެ. ވެބްސައިޓުގައި އަހަރެންގެ ޕްރޮފައިލުން އާ ކޯޑެއް ހައްދަވާ.',
  ],
  too_many: [
    'This writer already has {n} Telegram accounts linked. Unlink one in My profile on the website first.',
    'މި ލިޔުންތެރިޔާގެ {n} ޓެލެގްރާމް އެކައުންޓް މިހާރުވެސް ގުޅިފައި އެބައޮތް. ފުރަތަމަ ވެބްސައިޓުގައި "އަހަރެންގެ ޕްރޮފައިލް" އިން އެއް އެކައުންޓުގެ ގުޅުން ކަނޑާލައްވާ.',
  ],
  linked: [
    'Linked! You are {name} on the Juloodh website. Tap Menu for a new article, the writing helper or the language, or just send your article.',
    'ގުޅިއްޖެ! ޖުލޫދު ވެބްސައިޓުގައި ތިބޭފުޅާއަކީ {name}. އާ ލިޔުމަކަށް، ލިޔުމަށް އެހީއަށް، ނުވަތަ ބަސް ބަދަލުކުރުމަށް މެނޫ އަށް ފިއްތަވާ. ނުވަތަ ލިޔުން ފޮނުއްވާ.',
  ],
  hello: [
    'Hello {name}. Tap Menu for a new article, the writing helper or the language. Or just send your article: the first line becomes the title.',
    'އައްސަލާމު ޢަލައިކުމް {name}. އާ ލިޔުމަކަށް، ލިޔުމަށް އެހީއަށް، ނުވަތަ ބަސް ބަދަލުކުރުމަށް މެނޫ އަށް ފިއްތަވާ. ނުވަތަ ލިޔުން ފޮނުއްވާ. ފުރަތަމަ ލައިނަކީ ސުރުޚީ.',
  ],
  new_prompt: [
    'Send your article now.\n\n• The first line is the title, the rest is the article.\n• Long texts can come in several messages; I join them in order.\n• To pick a section, start the first line with its name and a colon, like: Breaking news: Your title\n• For a cover, send one photo, and a line starting with Photo: that describes it.\n\nTap Done when you have sent everything.',
    'ލިޔުން މިހާރު ފޮނުއްވާ.\n\n• ފުރަތަމަ ލައިނަކީ ސުރުޚީއެވެ. ދެން އޮންނާނީ މުޅި ލިޔުމެވެ.\n• ދިގު ލިޔުންތައް އެކި މެސެޖުތަކަށް ބަހާލައިގެން ފޮނުއްވިދާނެއެވެ؛ އޭރުން ފޮނުއްވި ތަރުތީބުން ގުޅުވައިދޭނަމެވެ.\n• ބައެއް ޚިޔާރުކުރުމަށް، ފުރަތަމަ ލައިން ފައްޓަވާނީ ބައިގެ ނަމަށްފަހު ކޯލަނެއް ޖަހައިގެންނެވެ. މިސާލަކަށް: އަވަސް ޚަބަރު: ތިބާގެ ސުރުޚީ\n• ކަވަރު ފޮޓޯއަކަށް އެއް ފޮޓޯ ފޮނުއްވާށެވެ. އަދި ފޮޓޯ ސިފަކޮށްދޭ ލިޔުންކޮޅު ފައްޓަވާނީ "ފޮޓޯ:" ނުވަތަ "Photo:" މިހެންނެވެ.\n\nހުރިހާ އެއްޗެއް ފޮނުއްވައި ނިމުމުން "ނިމުނީ" އަށް ފިތާލައްވާ.',
  ],
  received: [
    'Received {n} part(s), {w} words. Send more, or tap Done.',
    '{n} ބައި ލިބިއްޖެ، {w} ބަސް. އިތުރަށް ފޮނުއްވާ، ނުވަތަ ނިމުނީ އަށް ފިއްތަވާ.',
  ],
  btn_new: ['New article', 'އާ ލިޔުމެއް'],
  btn_lang: ['ދިވެހި', 'English'],
  btn_menu: ['Menu', 'މެނޫ'],
  btn_lang_menu: ['Language: change to ދިވެހި', 'ބަސް: English އަށް ބަދަލުކުރޭ'],
  menu_title: ['What would you like to do?', 'ކޮންކަމެއް ކުރައްވަން ބޭނުންފުޅުތޯ؟'],
  btn_done: ['Done', 'ނިމުނީ'],
  btn_cancel: ['Cancel', 'ކެންސަލް'],
  btn_open: ['Open draft', 'ޑްރާފްޓު ބަލާ'],
  btn_edit: ['Edit on the website', 'ވެބްސައިޓުގައި ބަދަލުކުރޭ'],
  btn_publish: ['Publish', 'ޝާއިޢުކުރޭ'],
  btn_review: ['Send for review', 'ރިވިއުއަށް ފޮނުވާ'],
  btn_view: ['View article', 'ލިޔުން ބަލާ'],
  lang_set: ['I will write to you in English from now on.', 'މިހާހިސާބުން ފެށިގެން މެސެޖުކުރާނީ ދިވެހި ބަހުންނެވެ.'],
  cancelled: ['Cancelled. Nothing was saved.', 'ކެންސަލްކުރެވިއްޖެ. އެއްވެސް އެއްޗެއް ރައްކާނުކުރެވޭ.'],
  nothing_yet: ['Nothing to save yet. Send your article first.', 'ރައްކާކުރާނެ އެއްޗެއް ނެތް. ފުރަތަމަ ލިޔުން ފޮނުއްވާ.'],
  need_text: ['Please send a title on the first line and the article below it.', 'ފުރަތަމަ ލައިނުގައި ސުރުޚީ، އަދި އޭގެ ދަށުން ލިޔުން ފޮނުއްވާ.'],
  saved: [
    'Saved as a draft:\n{title}\n\nSection: {section}\n{w} words, {m} min read{cover}\n\nTo change the section, tap another one below, then tap Publish or Send for review. Only you and the editors can see it until it is published.',
    'ޑްރާފްޓެއްގެ ގޮތުގައި ރައްކާކުރެވިއްޖެ:\n{title}\n\nބައި: {section}\n{w} ބަސް، ކިޔުމަށް {m} މިނެޓު{cover}\n\nބައި ބަދަލުކުރައްވަން ތިރީގައިވާ އެހެން ބައެއްގެ މައްޗަށް ފިއްތަވާ. ދެން "ޝާއިޢުކުރޭ" ނުވަތަ "ރިވިއުއަށް ފޮނުވާ" އަށް ފިއްތަވާ. ޝާއިޢުކުރެވެންދެން ފެންނާނީ ތިބޭފުޅާއާއި އެޑިޓަރުންނަށް.',
  ],
  title_made: [
    '\n\nYour first line was too long for a title, so all of it stays in the article and its first sentence became the title. To change the title, tap "Edit on the website".',
    '\n\nފުރަތަމަ ލައިން ސުރުޚީއަކަށް ވުރެ ދިގުވީމާ، އެ ލައިން މުޅިން ލިޔުމުގައި ބެހެއްޓީމު. ސުރުޚީއަކަށް ހެދީ އޭގެ ފުރަތަމަ ޖުމްލަ. ސުރުޚީ ބަދަލުކުރައްވަން "ވެބްސައިޓުގައި ބަދަލުކުރޭ" އަށް ފިއްތަވާ.',
  ],
  section_set: ['Section: {section}', 'ބައި: {section}'],
  cover_ok: ['\nCover photo added.', '\nކަވަރު ފޮޓޯ އިތުރުކުރެވިއްޖެ.'],
  cover_no_alt: [
    '\nCover photo added, but it has no description yet.',
    '\nކަވަރު ފޮޓޯ އިތުރުކުރެވިއްޖެ، ނަމަވެސް އަދި ސިފައެއް ނެތް.',
  ],
  published: ['Published!\n{title}', 'ޝާއިޢުކުރެވިއްޖެ!\n{title}'],
  sent_review: ['Sent for review. An editor or the owner will check it and publish it.\n{title}', 'ރިވިއުއަށް ފޮނުވައިފި. އެޑިޓަރަކު ނުވަތަ ވެރިފަރާތުން ބަލައި ޝާއިޢުކުރާނެ.\n{title}'],
  no_alt_alert: ['The photo has no description yet, so it can\'t be published. Send one short line saying what the photo shows, or add it on the website.', 'ފޮޓޯއަށް އަދި ސިފައެއް ނުލިޔެވޭތީ ޝާއިޢުނުކުރެވޭނެ. ފޮޓޯގައި ފެންނަ އެއްޗެއް ކުރުކޮށް އެއް ލައިނުން ފޮނުއްވާ، ނުވަތަ ވެބްސައިޓުގައި ލިޔުއްވާ.'],
  ask_alt: ['One more step: the photo needs a description for people who can\'t see it. Send one short line saying what the photo shows. Until then the article stays a draft.', 'އިތުރު އެއް ކަމެއް: ފޮޓޯ ނުފެންނަ މީހުންނަށްޓަކައި ފޮޓޯއަށް ސިފައެއް ބޭނުންވޭ. ފޮޓޯގައި ފެންނަ އެއްޗެއް ކުރުކޮށް އެއް ލައިނުން ފޮނުއްވާ. އެހާތަނަށް ލިޔުން ހުންނާނީ ޑްރާފްޓެއްގެ ގޮތުގައި.'],
  alt_saved: ['Photo description saved: {alt}', 'ފޮޓޯގެ ސިފަ ރައްކާކުރެވިއްޖެ: {alt}'],
  not_allowed: ['You cannot do this for this article.', 'މި ލިޔުމަށް މިކަން ކުރެއްވުމުގެ ހުއްދައެއް ނެތް.'],
  already_live: ['This article is already published.', 'މި ލިޔުން ވަނީ ޝާއިޢުކުރެވިފައި.'],
  gone: ['This article no longer exists.', 'މި ލިޔުމެއް މިހާރު ނެތް.'],
  only_text: ['I can take text and photos only.', 'ބަލައިގަނެވޭނީ ލިޔުމާއި ފޮޓޯ އެކަނި.'],
  one_photo: ['I already have a cover photo for this article, so I left this one out.', 'މި ލިޔުމަށް ކަވަރު ފޮޓޯއެއް ލިބިފައިވާތީ މި ފޮޓޯ ނުގަނެވުނު.'],
  error: ['Something went wrong. Please try again.', 'މައްސަލައެއް ދިމާވެއްޖެ. އަލުން މަސައްކަތްކޮށްލައްވާ.'],
  // ----- The writing helper -----
  btn_helper: ['Writing helper', 'ލިޔުމަށް އެހީ'],
  btn_helper_done: ['Finish with the helper', 'އެހީތެރިޔާ ނިންމާ'],
  helper_default_name: ['the writing helper', 'ލިޔުމުގެ އެހީތެރިޔާ'],
  helper_hello: [
    'Hi, I\'m {name}. Tell me what to write, by text or voice message, for example: "Write an article in Dhivehi about…". I\'ll save it as a draft, and you can ask me to change it. Nothing is published until you tap Publish or ask me to post it.',
    'އައްސަލާމު ޢަލައިކުމް، އަހަރެނަކީ {name}. ލިޔަންވީ ކޮންކަމެއްތޯ، މެސެޖަކުން ނުވަތަ އަޑު މެސެޖަކުން ބުނެދެއްވާ. މިސާލަކަށް: "... އާ ބެހޭ ލިޔުމެއް ދިވެހިން ލިޔެދީ". ޑްރާފްޓެއްގެ ގޮތުގައި ރައްކާކޮށްދޭނަން، އަދި ބަދަލުތައް ގެނައުމަށް ބުނެވިދާނެ. ޝާއިޢުކުރޭ އަށް ފިއްތަވަންދެން، ނުވަތަ ޕޯސްޓްކުރުމަށް ބުނެދެއްވަންދެން އެއްވެސް އެއްޗެއް ޝާއިޢެއް ނުކުރާނަން.',
  ],
  helper_bye: [
    'Finished with the helper. Your drafts stay saved. Plain text you send now is taken as an article again.',
    'އެހީތެރިޔާއާ ވާހަކަ ނިންމައިފި. ޑްރާފްޓުތައް ރައްކާވެފައި ހުންނާނެ. މިހާރު ފޮނުއްވާ ލިޔުން ބަލައިގަނެވޭނީ ލިޔުމެއްގެ ގޮތުގައި.',
  ],
  helper_not_set_up: [
    'The writing helper is not set up yet. The site owner adds its key on Netlify.',
    'ލިޔުމުގެ އެހީތެރިޔާ އަދި ސެޓަޕްކޮށްފައެއް ނެތް. ވެރިފަރާތުން ނެޓްލިފައިގައި އޭގެ ކީ އަޅުއްވާނެ.',
  ],
  helper_too_long: ['That voice message is too long. Please keep it under about 10 minutes.', 'މި އަޑު މެސެޖު ވަރަށް ދިގު. ގާތްގަނޑަކަށް 10 މިނެޓަށްވުރެ ކުރުކޮށް ފޮނުއްވާ.'],
  helper_listening: ['Listening and writing, please wait…', 'އަޑުއަހައި ލިޔަނީ، މަޑުކޮށްލައްވާ…'],
  helper_working: ['Writing, please wait…', 'ލިޔަނީ، މަޑުކޮށްލައްވާ…'],
  helper_slow: ['Still writing. It is taking a little longer than usual, please wait…', 'އަދިވެސް ލިޔަނީ. ކުޑަކޮށް ލަސްވަނީ، މަޑުކޮށްލައްވާ…'],
  helper_busy: ['The helper has had too many requests just now. Please try again in a minute.', 'މިވަގުތު އެހީތެރިޔާއަށް ގިނަ އެދުންތަކެއް އައިސްފި. އެއް މިނެޓުން އަލުން މަސައްކަތްކޮށްލައްވާ.'],
  helper_bad_key: ['The helper\'s key was not accepted. The site owner can check GEMINI_API_KEY on Netlify.', 'އެހީތެރިޔާގެ ކީ ގަބޫލެއް ނުކުރި. ވެރިފަރާތުން ނެޓްލިފައިގައި GEMINI_API_KEY ޗެކްކުރައްވާނެ.'],
  helper_failed: ['The helper could not answer that. Please try again, or say it another way.', 'އެހީތެރިޔާއަށް އެއަށް ޖަވާބެއް ނުދެވުނު. އަލުން، ނުވަތަ އެހެން ގޮތަކަށް ބުނެދެއްވާ.'],
  helper_cant_publish: ['You can\'t publish yet. Tap Send for review under the draft, and an editor will publish it.', 'ތިބޭފުޅާއަށް ޝާއިޢުކުރެވޭކަށް ނެތް. ޑްރާފްޓުގެ ދަށުގައިވާ ރިވިއުއަށް ފޮނުވާ އަށް ފިއްތަވާ، އެޑިޓަރަކު ޝާއިޢުކުރާނެ.'],
  helper_check: ['Please check these before publishing:', 'ޝާއިޢުކުރުމުގެ ކުރިން މިކަންކަން ޗެކްކޮށްލައްވާ:'],
  helper_more: ['To change it, just send me what to change, by text or voice.', 'ބަދަލުކުރަން ބޭނުންނަމަ، ބަދަލުކުރަންވީ ކަމެއް މެސެޖަކުން ނުވަތަ އަޑުން ފޮނުއްވާ.'],
  only_text_helper: ['I can take text and photos as an article. For the writing helper, send a voice message or tap Writing helper.', 'ލިޔުމެއްގެ ގޮތުގައި ބަލައިގަނެވޭނީ ލިޔުމާއި ފޮޓޯ. ލިޔުމަށް އެހީއަށް، އަޑު މެސެޖެއް ފޮނުއްވާ ނުވަތަ ލިޔުމަށް އެހީ އަށް ފިއްތަވާ.'],
};

export const bt = (lang, key, vars = {}) => (B[key][lang === 'dv' ? 1 : 0] || B[key][0]).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
