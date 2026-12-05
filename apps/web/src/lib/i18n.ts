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
  community: string;
  joinCommunity: string;
  openCommunity: string;
  recentConversations: string;
  browseCircles: string;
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
    crisisHelp: "Support resources",
    crisisBanner: "Practical steps and support contacts for online harassment, stalking, and blackmail.",
    joinCircles: "Support Circles",
    community: "Community",
    joinCommunity: "Join Community",
    openCommunity: "Open Community",
    recentConversations: "Recent conversations",
    browseCircles: "Browse circles",
    aiCompanion: "AI Companion",
    circlesTitle: "Anonymous Circles",
    settingsTitle: "Safety & Settings",
    noLoginNeeded: "No account, no ID check, zero data collected.",
    callNow: "Call",
    chooseLanguage: "Choose your language",
    staffSignIn: "Helper / Moderator / Partner Sign-In",
    getVerified: "Join Anonymously (Fayda / Vouch)",
    safeStepsTitle: "Online safety steps",
    hotlinesTitle: "Support contacts (check availability)",
    backHome: "Back to Home",
  },
  am: {
    appName: "እህት ለእህት",
    tagline: "ለሴቶች ብቻ የተዘጋጀ ሚስጥራዊ የድጋፍ መድረክ",
    quickExit: "ፈጣን መውጫ",
    crisisHelp: "የድጋፍ ምንጮች",
    crisisBanner: "ለመስመር ላይ ትንኮሳ እና ማስፈራራት መረጃ እና ድጋፍ።",
    joinCircles: "የድጋፍ ክበቦች",
    community: "ማህበረሰብ",
    joinCommunity: "ማህበረሰቡን ይቀላቀሉ",
    openCommunity: "ማህበረሰቡን ይክፈቱ",
    recentConversations: "የቅርብ ውይይቶች",
    browseCircles: "ክበቦችን ያስሱ",
    aiCompanion: "የAI አጋር",
    circlesTitle: "ሚስጥራዊ የውይይት ክበቦች",
    settingsTitle: "ደህንነት እና ቅንብሮች",
    noLoginNeeded: "ምንም መለያ፣ መታወቂያ ወይም መረጃ አይጠየቅም።",
    callNow: "ይደውሉ",
    chooseLanguage: "ቋንቋ ይምረጡ",
    staffSignIn: "የረዳት / የአወያይ / የአጋር መግቢያ",
    getVerified: "በሚስጥር ይቀላቀሉ (ፋይዳ / ዋስትና)",
    safeStepsTitle: "የዲጂታል ደህንነት እርምጃዎች",
    hotlinesTitle: "የድጋፍ አድራሻዎች (ተገኝነትን ያረጋግጡ)",
    backHome: "ወደ መነሻ",
  },
  om: {
    appName: "Ehit Le Ehit",
    tagline: "Bakka deeggarsa dubartootaa iccitii qabu",
    quickExit: "Ariitiin Ba'i",
    crisisHelp: "Maddoota Deeggarsaa",
    crisisBanner: "Odeeffannoo fi deeggarsa miidhaa interneetii irratti argadhu.",
    joinCircles: "Gareewwan Deeggarsaa",
    community: "Hawaasa",
    joinCommunity: "Hawaasatti Makamaa",
    openCommunity: "Hawaasa Bani",
    recentConversations: "Mariiwwan Dhiheenyaa",
    browseCircles: "Gareewwan Ilaalaa",
    aiCompanion: "Gargaaraa AI",
    circlesTitle: "Gareewwan Iccitii",
    settingsTitle: "Nageenya fi Qindaa'ina",
    noLoginNeeded: "Galmee hin gaafatu, odeeffannoo hin kuusu.",
    callNow: "Bilbili",
    chooseLanguage: "Afaan filadhu",
    staffSignIn: "Seensa Gargaaraa / Hordoftootaa",
    getVerified: "Iccitiin Makami (Fayda / Wabii)",
    safeStepsTitle: "Tarkaanfiiwwan Nageenya Dijitaalaa",
    hotlinesTitle: "Qunnamtiiwwan deeggarsaa",
    backHome: "Fuula Jalqabaatti Deebi'i",
  },
  ti: {
    appName: "እህት ለእህት",
    tagline: "ንደቂ ኣንስትዮ ጥራይ ዝተዳለወ ምስጢራዊ መድረኽ",
    quickExit: "ቅልጡፍ መውጽኢ",
    crisisHelp: "ምንጭታት ደገፍ",
    crisisBanner: "ንናይ ኢንተርነት ምጉዳእ መረዳእታን ደገፍን ርኸቢ።",
    joinCircles: "ክበባት ደገፍ",
    community: "ማሕበረሰብ",
    joinCommunity: "ናብ ማሕበረሰብ ተጸንበሩ",
    openCommunity: "ማሕበረሰብ ክፈቱ",
    recentConversations: "ናይ ቀረባ ዘተታት",
    browseCircles: "ክበባት ርኣዩ",
    aiCompanion: "AI ሓጋዚ",
    circlesTitle: "ምስጢራዊ ክበባት",
    settingsTitle: "ድሕንነትን ቅንብርን",
    noLoginNeeded: "ምዝገባ ወይ መንነት ኣይሓትትን።",
    callNow: "ደውሊ",
    chooseLanguage: "ቋንቋ ምረጺ",
    staffSignIn: "መእተዊ ሓገዝትን መመሓደርትን",
    getVerified: "ብምስጢር ተጸንበሪ (ፋይዳ / ውሕስና)",
    safeStepsTitle: "ስጉምትታት ድሕንነት ዲጂታል",
    hotlinesTitle: "ናይ ደገፍ መራኸቢታት",
    backHome: "ናብ መበገሲ ተመለሲ",
  },
  so: {
    appName: "Ehit Le Ehit",
    tagline: "Madal qarsoodi ah oo haweenka keliya loogu talagalay",
    quickExit: "Degdeg u Bax",
    crisisHelp: "Ilaha Taageerada",
    crisisBanner: "Hel talo iyo taageero ku saabsan dhibaataynta internetka.",
    joinCircles: "Kooxaha Taageerada",
    community: "Bulshada",
    joinCommunity: "Ku Biir Bulshada",
    openCommunity: "Fur Bulshada",
    recentConversations: "Wadahadalladii u dambeeyay",
    browseCircles: "Eeg kooxaha",
    aiCompanion: "Kaaliyaha AI",
    circlesTitle: "Kooxo Qarsoodi ah",
    settingsTitle: "Badbaadada iyo Dejinta",
    noLoginNeeded: "Looma baahna akoon ama aqoonsi.",
    callNow: "Wac",
    chooseLanguage: "Dooro luqaddaada",
    staffSignIn: "Galitaanka Kaaliyaha / Maamulaha",
    getVerified: "Si Qarsoodi ah u Biir",
    safeStepsTitle: "Tallaabooyinka Badbaadada Dijitaalka",
    hotlinesTitle: "Xiriirada taageerada",
    backHome: "Ku noqo Bogga Hore",
  },
};

export function t(lang: LanguageCode): CopyKeys {
  return COPY[lang] || COPY.en;
}

