export interface StageDefinition {
  name: string;
  description: string;
  tools: string[];
  promptTemplate?: string;
  approvalGate?: {
    type: "BINARY" | "SELECTION" | "COLLABORATIVE";
    approverRoles: string[];
  };
  successCriteria?: string;
  monitoringHook?:
    | string
    | {
        intervalMinutes: number;
        checkType: string;
      };
  transitions: {
    onComplete: string | null; // next stage name, null = workflow complete
    onReject?: string; // stage to return to on rejection
  };
}

export interface WorkflowDefinition {
  name: string;
  description: string;
  version: number;
  stages: StageDefinition[];
  completionCriteria?: string;
}

// --- Touchpoint Manifest (campaign_strategy output) ---

export interface TouchpointManifest {
  schemaVersion: "1.0";
  campaignName: string;
  targetAudience: string;
  narrative: string;
  touchpoints: Touchpoint[];
}

export interface Touchpoint {
  type: "email" | "one-pager" | "landing-page" | "blog-post" | "webinar" | "in-person" | "social-post" | "linkedin-ad";
  audience: string;
  timing: string;
  objective: string;
  location?: LocationContext;
}

export interface LocationContext {
  city: string;
  region: string;
  suggestedVenue?: string;
  timezone: string;
}

// --- AssetPlan (asset_planning output) ---

export interface AssetPlan {
  schemaVersion: "1.0";
  campaignName: string;
  assets: PlannedAsset[];
}

export type PlannedAsset =
  | EmailAsset
  | OnePagerAsset
  | LandingPageAsset
  | BlogPostAsset
  | WebinarAsset
  | SocialPostAsset
  | InPersonAsset;

export interface EmailAsset {
  type: "email";
  touchpointRef: string;
  variants: {
    audience: string;
    subjectLine: string;
    body: string;
    cta: string;
  }[];
}

export interface OnePagerAsset {
  type: "one-pager";
  touchpointRef: string;
  zestPrompt: string;
  talkingPoints: string[];
  targetPersona: string;
}

export interface LandingPageAsset {
  type: "landing-page";
  touchpointRef: string;
  slug: string;
  sections: LandingPageSection[];
}

export interface LandingPageSection {
  sectionType: "heroSection" | "contentBlock" | "ctaSection" | "formSection" | "cardGrid" | "statsBar";
  content: Record<string, unknown>;
}

export interface BlogPostAsset {
  type: "blog-post";
  touchpointRef: string;
  title: string;
  excerpt: string;
  body: string;
  categories: string[];
}

export interface WebinarAsset {
  type: "webinar";
  touchpointRef: string;
  title: string;
  description: string;
  dateTime: string;
  timezone: string;
  speakerSuggestions: string[];
  location?: LocationContext;
}

export interface SocialPostAsset {
  type: "social-post";
  touchpointRef: string;
  platform: "linkedin" | "linkedin-ad";
  variants: {
    copy: string;
    cta?: string;
  }[];
}

export interface InPersonAsset {
  type: "in-person";
  touchpointRef: string;
  suggestedVenue: string;
  agenda: string[];
  leaveBehinds: string[];
  location: LocationContext;
}
