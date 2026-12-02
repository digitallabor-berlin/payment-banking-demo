/** One film as the catalogue route serves it and the screens render it. */
export interface ArdMovie {
  id: string;
  title: string;
  imageUrl: string;
  ageRating: string;
  videoUrl?: string;
  websiteUrl?: string;
  duration?: string;
  description?: string;
}
