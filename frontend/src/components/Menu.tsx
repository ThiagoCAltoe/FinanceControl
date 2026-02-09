'use client'

import { useRouter } from 'next/navigation'
import { usePathname } from 'next/navigation'

interface MenuProps {
  userName?: string
}

export default function Menu({ userName }: MenuProps) {
  const router = useRouter()
  const pathname = usePathname()

  const logout = () => {
    localStorage.clear()
    router.push('/auth/login')
  }

  const navItems = [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/transactions', label: 'Transações' },
    { href: '/cards', label: 'Cartões' },
    { href: '/incomes', label: 'Rendas' },
    { href: '/savings', label: 'Caixinhas' },
    { href: '/invoices/review', label: 'Revisar Faturas' },
    { href: '/accounts', label: 'Contas' },
    { href: '/categories', label: 'Categorias' },
    { href: '/whatsapp', label: 'WhatsApp' },
  ]

  return (
    <header className="bg-white shadow-sm">
      <div className="max-w-7xl mx-auto px-4 py-4">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold text-blue-600">FinControl</h1>
          <div className="flex items-center gap-4">
            {userName && <span className="text-sm text-gray-600">Olá, {userName}</span>}
            <button onClick={logout} className="text-sm text-red-600 hover:underline">
              Sair
            </button>
          </div>
        </div>
        <nav className="flex gap-2 overflow-x-auto">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className={`px-4 py-2 rounded-lg whitespace-nowrap ${
                pathname === item.href
                  ? 'bg-blue-600 text-white'
                  : 'bg-white hover:bg-gray-100'
              }`}
            >
              {item.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  )
}
