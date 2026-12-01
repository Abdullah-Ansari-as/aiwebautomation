import { Badge } from "@/components/shared/badge";
import { statusLabel, type PostStatus } from "@/lib/post-options";

const tone: Record<PostStatus, "success" | "accent" | "neutral" | "warning" | "danger"> = {
  published: "success",
  scheduled: "accent",
  draft: "neutral",
  private: "warning",
  trash: "danger",
};

export function PostStatusBadge({ status }: { status: PostStatus }) {
  return <Badge tone={tone[status]}>{statusLabel(status)}</Badge>;
}
