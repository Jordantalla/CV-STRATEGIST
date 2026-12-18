import type { ProfileData } from "../../core/profile/gaps";
import { certifications, education, experiences, languages, profile, projects, skills } from "../../lib/ipc";

/** Tout le profil maître, lu en parallèle (rubrique « À compléter », CV). */
export async function loadProfileData(): Promise<ProfileData> {
  const [p, edu, exp, sk, cert, proj, lang] = await Promise.all([
    profile.get(),
    education.list(),
    experiences.list(),
    skills.list(),
    certifications.list(),
    projects.list(),
    languages.list(),
  ]);
  return { profile: p, education: edu, experiences: exp, skills: sk, certifications: cert, projects: proj, languages: lang };
}
