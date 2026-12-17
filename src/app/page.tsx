import { redirect } from "next/navigation";

/** 首页直接进入日记（用户未选择仪表盘首页） */
export default function Home() {
  redirect("/journal");
}
