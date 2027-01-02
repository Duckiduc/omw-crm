import type { Language } from "../types/db.ts";

/** Texts the server writes itself: emails. Everything else is translated in the web app. */
const MESSAGES = {
  en: {
    invitationSubject: (workspace: string) => `Join ${workspace} on OMW CRM`,
    invitationBody: (by: string, workspace: string, link: string) =>
      `${by} invited you to join ${workspace}.\n\nCreate your account here:\n${link}\n\nThis link works for 7 days.`,
    resetSubject: "Choose a new password",
    resetBody: (link: string) =>
      `Someone asked for a new password for your OMW CRM account. Choose it here:\n${link}\n\nThis link works once, for 1 hour. If it wasn't you, ignore this email.`,
    testSubject: "OMW CRM test message",
    testBody: "Your mail server works. Invitations, password links and morning emails will be sent from this address.",
    morningSubject: (count: number) => `Your day: ${count} ${count === 1 ? "thing" : "things"} to do`,
    overdue: "Overdue",
    today: "Today",
    noNextStep: "Open deals with no next step",
    more: (count: number) => `and ${count} more`,
    openMyDay: "Open My day",
    turnOff: "You can turn this email off in your profile.",
  },
  fr: {
    invitationSubject: (workspace: string) => `Rejoignez ${workspace} sur OMW CRM`,
    invitationBody: (by: string, workspace: string, link: string) =>
      `${by} vous invite à rejoindre ${workspace}.\n\nCréez votre compte ici :\n${link}\n\nCe lien est valable 7 jours.`,
    resetSubject: "Choisissez un nouveau mot de passe",
    resetBody: (link: string) =>
      `Un nouveau mot de passe a été demandé pour votre compte OMW CRM. Choisissez-le ici :\n${link}\n\nCe lien fonctionne une seule fois, pendant 1 heure. Si la demande ne vient pas de vous, ignorez cet e-mail.`,
    testSubject: "Message de test OMW CRM",
    testBody:
      "Votre serveur de messagerie fonctionne. Les invitations, les liens de mot de passe et les e-mails du matin partiront de cette adresse.",
    morningSubject: (count: number) => `Votre journée : ${count} ${count < 2 ? "chose" : "choses"} à faire`,
    overdue: "En retard",
    today: "Aujourd'hui",
    noNextStep: "Affaires ouvertes sans prochaine étape",
    more: (count: number) => `et ${count} de plus`,
    openMyDay: "Ouvrir Ma journée",
    turnOff: "Vous pouvez désactiver cet e-mail dans votre profil.",
  },
};

export const messages = (language: Language) => MESSAGES[language];
