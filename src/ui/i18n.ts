const ar: Record<string, string> = {
  Dashboard: 'لوحة التحكم', 'Call management': 'إدارة المكالمات', 'My campaigns': 'حملاتي', Campaigns: 'الحملات', Leads: 'العملاء المحتملون', Calendar: 'التقويم', Numbers: 'الأرقام',
  Team: 'الفريق', Compliance: 'الامتثال', Settings: 'الإعدادات', Workspace: 'مساحة العمل', Telephony: 'الاتصالات', Engagement: 'التفاعل', Admin: 'الإدارة', Account: 'الحساب',
  'Sign in': 'تسجيل الدخول', 'Sign out': 'تسجيل الخروج', Today: 'اليوم', Week: 'أسبوع', Month: 'شهر', Available: 'متاح', Break: 'استراحة', 'Total calls': 'إجمالي المكالمات',
  'Connected calls': 'المكالمات المتصلة', 'Avg. talk time': 'متوسط المحادثة', Inbound: 'واردة', Outbound: 'صادرة', Call: 'اتصال', 'Hang up': 'إنهاء', Save: 'حفظ', Cancel: 'إلغاء',
};
let lang = 'en';
export const setLang = (l: string) => { lang = l; document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'; };
export const t = (s: string) => (lang === 'ar' && ar[s]) || s;
