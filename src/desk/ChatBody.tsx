import { Image } from "antd";
import { toApiUrl } from "../api.ts";
import { ChatMarkdownText } from "./ChatMarkdownText.tsx";
import { useTr } from "./language.tsx";

export function ChatBody(props: { taskId: string; message: { id: string; body: string; has_image?: boolean; image_url?: string } }) {
  const tr = useTr();
  if (props.message.body === "Tin nhắn đã được thu hồi") {
    return <p className="chat-recalled">{tr("Tin nhắn đã được thu hồi", "消息已撤回")}</p>;
  }
  const caption = props.message.has_image && (props.message.body === "Khách gửi ảnh." || props.message.body === "Đã gửi ảnh.") ? "" : props.message.body;
  const image = props.message.image_url || (props.message.has_image ? toApiUrl(`/api/v1/tasks/${props.taskId}/messages/${props.message.id}/image`) : "");
  return (
    <>
      {image ? (
        <Image
          classNames={{ root: "chat-photo-frame", image: "chat-photo" }}
          alt={tr("Ảnh khách gửi", "客户发送的图片")}
          src={image}
          preview={{ mask: tr("Phóng to", "放大") }}
        />
      ) : null}
      {caption ? <ChatMarkdownText text={caption} /> : null}
    </>
  );
}
