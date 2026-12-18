"use client"

import { useEffect, useState } from "react"
import { ArrowUp } from "lucide-react"
import { useI18n } from "@/lib/i18n/context"

export function BackToTopButton() {
  const { locale } = useI18n()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const getScrollTop = () => {
      const mainEl = document.querySelector("main.page-content")
      const mainScroll = mainEl ? mainEl.scrollTop : 0
      return Math.max(window.scrollY || 0, document.documentElement.scrollTop || 0, mainScroll)
    }

    const handleScroll = () => {
      setVisible(getScrollTop() > 300)
    }

    handleScroll()
    window.addEventListener("scroll", handleScroll, { passive: true })
    const mainEl = document.querySelector("main.page-content")
    mainEl?.addEventListener("scroll", handleScroll, { passive: true })

    return () => {
      window.removeEventListener("scroll", handleScroll)
      mainEl?.removeEventListener("scroll", handleScroll)
    }
  }, [])

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" })
    const mainEl = document.querySelector("main.page-content")
    if (mainEl && mainEl.scrollTop > 0) {
      mainEl.scrollTo({ top: 0, behavior: "smooth" })
    }
  }

  if (!visible) return null

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label={locale === "ru" ? "Вернуться наверх" : "Back to top"}
      title={locale === "ru" ? "Вернуться наверх" : "Back to top"}
      className="fixed bottom-5 right-5 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full border border-red-500/40 bg-[#141925]/90 text-white shadow-lg backdrop-blur transition-all hover:scale-105 hover:border-red-500 hover:bg-red-600 focus:outline-none focus:ring-2 focus:ring-red-500 sm:bottom-6 sm:right-6"
    >
      <ArrowUp className="h-5 w-5" />
    </button>
  )
}
