// Instagram audit results.

export type InstagramStatus =
  | 'checked' // profile read
  | 'no_login' // link known, but you haven't logged in to Instagram in Settings
  | 'cap' // today's profile limit reached — will be checked later
  | 'not_found' // profile doesn't exist / was removed
  | 'private' // private account (counts only)
  | 'error'

export interface InstagramProfile {
  username: string
  fullName: string | null
  followers: number | null
  following: number | null
  posts: number | null
  bio: string | null
  externalUrl: string | null
  category: string | null
  isPrivate: boolean
  verified: boolean
  /** ISO date of the newest post (pinned posts included only if newest). */
  lastPostAt: string | null
  postsLast30: number | null
  postsLast90: number | null
  /** No post in 90 days. */
  inactive: boolean | null
  /** Fewer than 4 posts in the last 30 days. */
  lowActivity: boolean | null
  lowFollowers: boolean | null
  /** Saved thumbnails of the latest 9 posts (paths inside the media folder). */
  images: string[]
  /** 3×3 grid image sent to the AI. */
  gridImage: string | null
  checkedAt: string
}

export interface InstagramLoginStatus {
  loggedIn: boolean
  username: string | null
  checkedToday: number
  dailyCap: number
}

export interface LeadInstagram {
  status: InstagramStatus
  url: string | null
  profile: InstagramProfile | null
  ai: { score: number; issues: string[]; summary: string } | null
  message: string | null
}
