export type LanguageCode = "am" | "om" | "ti" | "so" | "en";

export const LANGUAGES: { code: LanguageCode; label: string; nativeLabel: string }[] = [
  { code: "am", label: "Amharic", nativeLabel: "አማርኛ" },
  { code: "om", label: "Afaan Oromo", nativeLabel: "Afaan Oromoo" },
  { code: "ti", label: "Tigrinya", nativeLabel: "ትግርኛ" },
  { code: "so", label: "Somali", nativeLabel: "Soomaali" },
  { code: "en", label: "English", nativeLabel: "English" },
];

export const REGION_BANDS = [
  { value: "unspecified", label: "Prefer not to say" },
  { value: "addis_ababa", label: "Addis Ababa / Central" },
  { value: "oromia", label: "Oromia" },
  { value: "amhara", label: "Amhara" },
  { value: "tigray", label: "Tigray" },
  { value: "somali", label: "Somali" },
  { value: "south_west", label: "South / Sidama / Central" },
];

type CopyKeys = {
  appName: string;
  tagline: string;
  quickExit: string;
  crisisHelp: string;
  crisisBanner: string;
  joinCircles: string;
  aiCompanion: string;
  circlesTitle: string;
  settingsTitle: string;
  noLoginNeeded: string;
  callNow: string;
  chooseLanguage: string;
  staffSignIn: string;
  getVerified: string;
  safeStepsTitle: string;
  hotlinesTitle: string;
  backHome: string;
};

const COPY: Record<LanguageCode, CopyKeys> = {
  en: {
    appName: "Ehit Le Ehit",
    tagline: "Private, women-only support space",
    quickExit: "Quick Exit",
    crisisHelp: "Urgent Crisis Help",
    crisisBanner: "Need urgent help? One-tap hotlines & safe steps — no sign-up required.",
    joinCircles: "Support Circles",
    aiCompanion: "AI Companion",
    circlesTitle: "Anonymous Circles",
    settingsTitle: "Safety & Settings",
    noLoginNeeded: "No account, no ID check, zero data collected.",
    callNow: "Call",
    chooseLanguage: "Choose your language",
    staffSignIn: "Helper / Moderator / Partner Sign-In",
    getVerified: "Join Anonymously (Fayda / Vouch)",
    safeStepsTitle: "Immediate Safe Steps",
    hotlinesTitle: "Verified Helplines (Tap to Call)",
    backHome: "Back to Home",
  },
  am: {
    appName: "እህት ለእህት",
    tagline: "ለሴቶች ብቻ የተዘጋጀ ሚስጥራዊ የድጋፍ መድረክ",
    quickExit: "ፈጣን መውጫ",
    crisisHelp: "አስቸኳይ እርዳታ",
    crisisBanner: "አስቸኳይ እርዳታ ይፈልጋሉ? ያለ ምዝገባ የስልክ መስመሮችን እና ደህንነታቸው የተጠበቀ እርምጃዎችን ያግኙ።",
    joinCircles: "የድጋፍ ክበቦች",
    aiCompanion: "የAI አጋር",
    circlesTitle: "ሚስጥራዊ የውይይት ክበቦች",
    settingsTitle: "ደህንነት እና ቅንብሮች",
    noLoginNeeded: "ምንም መለያ፣ መታወቂያ ወይም መረጃ አይጠየቅም።",
    callNow: "ይደውሉ",
    chooseLanguage: "ቋንቋ ይምረጡ",
    staffSignIn: "የረዳት / የአወያይ / የአጋር መግቢያ",
    getVerified: "በሚስጥር ይቀላቀሉ (ፋይዳ / ዋስትና)",
    safeStepsTitle: "አፋጣኝ የደህንነት እርምጃዎች",
    hotlinesTitle: "የእርዳታ ስልክ መስመሮች (ለመደወል ይንኩ)",
    backHome: "ወደ መነሻ",
  },
  om: {
    appName: "Ehit Le Ehit",
    tagline: "Bakka deeggarsa dubartootaa iccitii qabu",
    quickExit: "Ariitiin Ba'i",
    crisisHelp: "Gargaarsa Hatattamaa",
    crisisBanner: "Gargaarsa hatattamaa barbaadduu? Galmee malee sarara gargaarsaa argadhaa.",
    joinCircles: "Gareewwan Deeggarsaa",
    aiCompanion: "Gargaaraa AI",
    circlesTitle: "Gareewwan Iccitii",
    settingsTitle: "Nageenya fi Qindaa'ina",
    noLoginNeeded: "Galmee hin gaafatu, odeeffannoo hin kuusu.",
    callNow: "Bilbili",
    chooseLanguage: "Afaan filadhu",
    staffSignIn: "Seensa Gargaaraa / Hordoftootaa",
    getVerified: "Iccitiin Makami (Fayda / Wabii)",
    safeStepsTitle: "Tarkaanfiiwwan Nageenyaa Hatattamaa",
    hotlinesTitle: "Sararawwan Gargaarsaa (Bilbiluuf Tuqi)",
    backHome: "Fuula Jalqabaatti Deebi'i",
  },
  ti: {
    appName: "እህት ለእህት",
    tagline: "ንደቂ ኣንስትዮ ጥራይ ዝተዳለወ ምስጢራዊ መድረኽ",
    quickExit: "ቅልጡፍ መውጽኢ",
    crisisHelp: "ህጹጽ ሓገዝ",
    crisisBanner: "ህጹጽ ሓገዝ የድልየኪ ድዩ? ብዘይ ምዝገባ ናይ ሓገዝ ስልክታት ርኸቢ።",
    joinCircles: "ክበባት ደገፍ",
    aiCompanion: "AI ሓጋዚ",
    circlesTitle: "ምስጢራዊ ክበባት",
    settingsTitle: "ድሕንነትን ቅንብርን",
    noLoginNeeded: "ምዝገባ ወይ መንነት ኣይሓትትን።",
    callNow: "ደውሊ",
    chooseLanguage: "ቋንቋ ምረጺ",
    staffSignIn: "መእተዊ ሓገዝትን መመሓደርትን",
    getVerified: "ብምስጢር ተጸንበሪ (ፋይዳ / ውሕስና)",
    safeStepsTitle: "ህጹጻት ስጉምትታት ድሕንነት",
    hotlinesTitle: "ናይ ሓገዝ መስመራት",
    backHome: "ናብ መበገሲ ተመለሲ",
  },
  so: {
    appName: "Ehit Le Ehit",
    tagline: "Madal qarsoodi ah oo haweenka keliya loogu talagalay",
    quickExit: "Degdeg u Bax",
    crisisHelp: "Gargaar Degdeg ah",
    crisisBanner: "Ma u baahan tahay gargaar degdeg ah? Hel khadadka caawimaadda diiwaangelin la'aan.",
    joinCircles: "Kooxaha Taageerada",
    aiCompanion: "Kaaliyaha AI",
    circlesTitle: "Kooxo Qarsoodi ah",
    settingsTitle: "Badbaadada iyo Dejinta",
    noLoginNeeded: "Looma baahna akoon ama aqoonsi.",
    callNow: "Wac",
    chooseLanguage: "Dooro luqaddaada",
    staffSignIn: "Galitaanka Kaaliyaha / Maamulaha",
    getVerified: "Si Qarsoodi ah u Biir",
    safeStepsTitle: "Tallaabooyinka Badbaadada Degdegga ah",
    hotlinesTitle: "Khadadka Caawimaadda",
    backHome: "Ku noqo Bogga Hore",
  },
};

export function t(lang: LanguageCode): CopyKeys {
  return COPY[lang] || COPY.en;
}

