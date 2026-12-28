'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRfScanner } from '@/hooks/useRfScanner';
import RfScannerPanel, {
  type RfProductTarget,
  type RfQuickMode,
} from '@/components/RfScannerPanel';
import { supabase } from '@/lib/supabase';
import { downloadCsv } from '@/lib/exportCsv';
import { QRCodeSVG } from 'qrcode.react';
import Barcode from 'react-barcode';
import QrScanner from '@/components/QrScanner';
import PasswordChecklist, {
  getPasswordChecks,
  hasSequentialRun,
} from '@/components/PasswordChecklist';
import {
  Package,
  LogOut,
  Plus,
  Trash2,
  Building2,
  ArrowDownCircle,
  ArrowUpCircle,
  RefreshCw,
  Camera,
  History,
  Pencil,
  Search,
  X,
  RotateCcw,
  Printer,
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  DollarSign,
  AlertTriangle,
  Layers,
  Download,
  Warehouse,
  Users,
  UserCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';

interface Product {
  id: string;
  sku: string;
  name: string;
  sale_price: number;
  pallet_price: number;
  units_per_pallet: number;
  min_stock: number;
  manufactured_date: string | null;
  expiration_date: string | null;
  is_deleted: boolean;
  stock: number;
}

interface Profile {
  organization_id: string | null;
  warehouse_id: string | null;
  full_name: string | null;
  role: string;
  rut?: string | null;
  phone?: string | null;
  address?: string | null;
  birth_date?: string | null;
  org_name?: string;
}

interface TeamMember {
  id: string;
  full_name: string | null;
  role: string;
  warehouse_id: string | null;
}

interface WarehouseItem {
  id: string;
  name: string;
}

interface MovementRow {
  id: string;
  product_id: string;
  type: 'ENTRADA' | 'SALIDA' | 'AJUSTE';
  quantity: number;
  note: string | null;
  created_at: string;
  user_id?: string | null;
  actor_name?: string | null;
}

interface BatchItem {
  dateKey: string;
  qty: number;
  unit: string;
  rawUnit: 'un.' | 'pallet';
}

interface InventoryBatchRow {
  id: string;
  product_id: string;
  unit_type: 'pallet' | 'unit';
  quantity: number;
  manufactured_date: string | null;
  expiration_date: string | null;
}

const MOVEMENT_REASONS: Record<'ENTRADA' | 'SALIDA' | 'AJUSTE', string[]> = {
  ENTRADA: ['Compra / Reposición', 'Devolución de cliente', 'Ingreso de lote', 'Otro'],
  SALIDA: ['Venta', 'Merma / Vencimiento', 'Devolución a proveedor', 'Consumo interno', 'Otro'],
  AJUSTE: ['Conteo físico', 'Corrección de lote', 'Auditoría', 'Otro'],
};

const ALL_MOVEMENT_REASONS = Array.from(
  new Set([
    ...MOVEMENT_REASONS.ENTRADA,
    ...MOVEMENT_REASONS.SALIDA,
    ...MOVEMENT_REASONS.AJUSTE,
  ])
);

const MIN_STOCK_UNITS_STORAGE_KEY = 'dstock_min_stock_units_v1';

function isSyntheticRutEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.toLowerCase().endsWith('@rut.dstock.local'));
}

function isValidRealEmail(email: string): boolean {
  return (
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    !isSyntheticRutEmail(email)
  );
}

function cleanRut(value: string): string {
  return value.replace(/[^0-9kK]/g, '').toUpperCase();
}

function validateStrongPassword(password: string): string | null {
  if (password.length < 8) {
    return 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'La contraseña debe incluir al menos una letra mayúscula.';
  }
  if (!/\d/.test(password)) {
    return 'La contraseña debe incluir al menos un número.';
  }
  if (!/[!@?&$#*%=]/.test(password)) {
    return 'La contraseña debe incluir al menos un carácter especial (!, @, ?, &, $, #, *, %, =).';
  }
  if (hasSequentialRun(password, 4)) {
    return 'No uses 4+ letras o números seguidos (ej: abcd, 1234).';
  }
  return null;
}

function formatRoleLabel(role: string | null | undefined) {
  const normalized = String(role || '').toLowerCase().trim();
  if (normalized === 'admin' || normalized === 'owner' || normalized === 'administrador') {
    return 'Administrador (a)';
  }
  return 'Operario';
}

function isValidManufacturedDate(value: string | null | undefined): boolean {
  if (!value) return false;
  const clean = String(value).trim();
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return year >= 1900 && month >= 1 && month <= 12 && day >= 1 && day <= 31;
  }
  const dmyMatch = clean.match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    return year >= 1900 && month >= 1 && month <= 12 && day >= 1 && day <= 31;
  }
  return false;
}

function formatDateDMY(value: string | null | undefined) {
  if (!value) return 'Sin vencimiento';
  const clean = String(value).trim();
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  }
  const dmyMatch = clean.match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (dmyMatch) {
    return clean;
  }
  return clean;
}

function getExpirationInfo(dateStr: string | null | undefined) {
  if (!dateStr) {
    return { className: 'text-slate-400', badge: '', isUrgent: false, diffDays: null as number | null };
  }

  let year = 0;
  let month = 0;
  let day = 0;

  const isoMatch = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  const dmyMatch = String(dateStr).trim().match(/^(\d{2})-(\d{2})-(\d{4})/);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]) - 1;
    day = Number(isoMatch[3]);
  } else if (dmyMatch) {
    day = Number(dmyMatch[1]);
    month = Number(dmyMatch[2]) - 1;
    year = Number(dmyMatch[3]);
  } else {
    return { className: 'text-amber-300/90', badge: '', isUrgent: false, diffDays: null as number | null };
  }

  const expDate = new Date(year, month, day);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const diffDays = Math.round((expDate.getTime() - today.getTime()) / 86400000);

  if (diffDays < 0) {
    return { className: 'text-red-400 font-semibold', badge: ' · Vencido', isUrgent: true, diffDays };
  }
  if (diffDays <= 30) {
    return { className: 'text-red-400 font-semibold', badge: ` · ${diffDays}d`, isUrgent: true, diffDays };
  }
  return { className: 'text-amber-300/90', badge: '', isUrgent: false, diffDays };
}

function getMovementSign(type: 'ENTRADA' | 'SALIDA' | 'AJUSTE', note: string | null): string {
  if (type === 'ENTRADA') return '+';
  if (type === 'SALIDA') return '-';
  const match = note?.match(/\(([+-])\d+/);
  return match ? match[1] : '=';
}

function cleanNoteText(
  note: string | null,
  type?: 'ENTRADA' | 'SALIDA' | 'AJUSTE',
  quantity?: number
): string {
  if (!note) return '—';
  const normalized = note
    .replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3-$2-$1')
    .replace(/^\[|\]$/g, '')
    .replace(/\[([^\]]+)\]/g, '$1')
    .trim();

  if (!type || quantity === undefined) {
    return normalized || '—';
  }

  const sign = getMovementSign(type, normalized);
  const unit = formatUnitLabel(quantity, extractUnitFromNote(normalized));
  const prefix = `${sign}${quantity} ${unit}`;

  if (normalized.startsWith('+') || normalized.startsWith('-') || normalized.startsWith('=')) {
    return normalized;
  }

  return `${prefix} · ${normalized}`;
}

function extractExpirationFromNote(note: string | null): string | null {
  if (!note) return null;
  const isoMatch = note.match(/Venc:\s*(\d{4}-\d{2}-\d{2})/i);
  if (isoMatch) return isoMatch[1];
  const dmyMatch = note.match(/Venc:\s*(\d{2}-\d{2}-\d{4})/i);
  if (dmyMatch) {
    return `${dmyMatch[1].slice(6, 10)}-${dmyMatch[1].slice(3, 5)}-${dmyMatch[1].slice(0, 2)}`;
  }
  return null;
}

function extractUnitFromNote(note: string | null): 'pallet' | 'un.' {
  if (!note) return 'un.';
  const prefix = note.split(/[·(]/)[0] || '';
  if (/\bpallet(s)?\b/i.test(prefix)) return 'pallet';
  if (/\bun(idad(es)?|\.)?\b/i.test(prefix)) return 'un.';
  return /pallet/i.test(note) ? 'pallet' : 'un.';
}

function extractMixedAdjustFromNote(note: string | null): { pallets: number; units: number } | null {
  if (!note) return null;
  const match = note.match(/=(\d+)\s*pallets?\s*\+\s*(\d+)\s*un/i);
  if (!match) return null;
  return { pallets: Number(match[1]) || 0, units: Number(match[2]) || 0 };
}

function extractReasonFromNote(note: string | null): string | null {
  if (!note) return null;
  const match = note.match(/Motivo:\s*([^·]+)/i);
  return match ? match[1].trim() : null;
}

function formatUnitLabel(qty: number, unit: 'un.' | 'pallet') {
  if (unit === 'pallet') {
    return qty === 1 ? 'pallet' : 'pallets';
  }
  return 'un.';
}

function formatCatalogUnitLabel(qty: number, unit: 'un.' | 'pallet') {
  if (unit === 'pallet') {
    return qty === 1 ? 'pallet' : 'pallets';
  }
  return qty === 1 ? 'unidad' : 'unidades';
}

function formatSplitStockLabel(
  palletQty: number,
  unitQty: number,
  fallbackStock: number,
  fallbackUnit: 'un.' | 'pallet'
) {
  const parts: string[] = [];
  if (palletQty > 0) {
    parts.push(`${palletQty} ${formatCatalogUnitLabel(palletQty, 'pallet')}`);
  }
  if (unitQty > 0) {
    parts.push(`${unitQty} ${formatCatalogUnitLabel(unitQty, 'un.')}`);
  }
  if (parts.length > 0) {
    return parts.join(' · ');
  }
  return `${fallbackStock} ${formatCatalogUnitLabel(fallbackStock, fallbackUnit)}`;
}

export default function HomePage() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [userId, setUserId] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [authEmailRaw, setAuthEmailRaw] = useState('');
  const [warehouses, setWarehouses] = useState<WarehouseItem[]>([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [showNewWarehouseModal, setShowNewWarehouseModal] = useState(false);
  const [newWarehouseName, setNewWarehouseName] = useState('');
  const [creatingWarehouse, setCreatingWarehouse] = useState(false);

  const [editingWarehouse, setEditingWarehouse] = useState(false);
  const [warehouseNameInput, setWarehouseNameInput] = useState('');
  const [savingWarehouse, setSavingWarehouse] = useState(false);

  const [onboardingTab, setOnboardingTab] = useState<'create' | 'join'>(() => {
    if (typeof window === 'undefined') return 'create';
    try {
      return window.localStorage.getItem('dstock_entry_type') === 'user' ? 'join' : 'create';
    } catch {
      return 'create';
    }
  });
  const [newOrgName, setNewOrgName] = useState('');
  const [newInitialWhName, setNewInitialWhName] = useState('Bodega Principal');
  const [creatingOrg, setCreatingOrg] = useState(false);

  const [showTeamModal, setShowTeamModal] = useState(false);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(false);
  const [removingMemberId, setRemovingMemberId] = useState('');
  const [updatingMemberId, setUpdatingMemberId] = useState('');

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileFullName, setProfileFullName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [profileBirthDate, setProfileBirthDate] = useState('');
  const [profileEmailInput, setProfileEmailInput] = useState('');
  const [profileCurrentPassword, setProfileCurrentPassword] = useState('');
  const [profileNewPassword, setProfileNewPassword] = useState('');
  const [profileConfirmPassword, setProfileConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [batches, setBatches] = useState<InventoryBatchRow[]>([]);
  const [minStockUnits, setMinStockUnits] = useState<Record<string, 'un.' | 'pallet'>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(MIN_STOCK_UNITS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, 'un.' | 'pallet'>;
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      return {};
    }
    return {};
  });
  const [selectedQr, setSelectedQr] = useState<Product | null>(null);
  const [selectedBatchProduct, setSelectedBatchProduct] = useState<Product | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [scannerMode, setScannerMode] = useState<'movement' | 'create'>('movement');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [movementReasonFilter, setMovementReasonFilter] = useState<string>('ALL');

  const skuInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteRole, setInviteRole] = useState<'operator' | 'admin'>('operator');
  const [inviteWarehouseId, setInviteWarehouseId] = useState('');
  const [generatedCode, setGeneratedCode] = useState('');
  const [generatingCode, setGeneratingCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);

  const [editingOrg, setEditingOrg] = useState(false);
  const [orgNameInput, setOrgNameInput] = useState('');
  const [savingOrg, setSavingOrg] = useState(false);

  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [palletPrice, setPalletPrice] = useState('');
  const [unitsPerPallet, setUnitsPerPallet] = useState('1');
  const [minStock, setMinStock] = useState('5');
  const [minStockUnit, setMinStockUnit] = useState<'un.' | 'pallet'>('un.');
  const [initialStock, setInitialStock] = useState('0');
  const [createUnit, setCreateUnit] = useState<'un.' | 'pallet'>('un.');
  const [manufacturedDate, setManufacturedDate] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editSku, setEditSku] = useState('');
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editPalletPrice, setEditPalletPrice] = useState('0');
  const [editUnitsPerPallet, setEditUnitsPerPallet] = useState('1');
  const [editMinStock, setEditMinStock] = useState('5');
  const [editMinStockUnit, setEditMinStockUnit] = useState<'un.' | 'pallet'>('un.');
  const [editManufacturedDate, setEditManufacturedDate] = useState('');
  const [editExpirationDate, setEditExpirationDate] = useState('');
  const [updating, setUpdating] = useState(false);

  const [moveProductId, setMoveProductId] = useState('');
  const [moveType, setMoveType] = useState<'ENTRADA' | 'SALIDA' | 'AJUSTE'>('ENTRADA');
  const [moveReason, setMoveReason] = useState<string>(MOVEMENT_REASONS.ENTRADA[0]);
  const [moveQty, setMoveQty] = useState('1');
  const [moveUnit, setMoveUnit] = useState<'un.' | 'pallet'>('un.');
  const [moveLooseUnits, setMoveLooseUnits] = useState('0');
  const [moveManufacturedDate, setMoveManufacturedDate] = useState('');
  const [moveExpirationDate, setMoveExpirationDate] = useState('');
  const [moveNote, setMoveNote] = useState('');
  const [moving, setMoving] = useState(false);

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [rfQuickMode, setRfQuickMode] = useState<RfQuickMode>('select');
  const [rfLastCode, setRfLastCode] = useState('');
  const [pendingRfDeleteProduct, setPendingRfDeleteProduct] =
    useState<RfProductTarget | null>(null);

  const roleNormalized = String(profile?.role || '').toLowerCase().trim();
  const isAdmin =
    roleNormalized === 'admin' ||
    roleNormalized === 'owner' ||
    roleNormalized === 'administrador';
  const roleLabel = formatRoleLabel(profile?.role);

  const selectedMoveProduct = products.find((p) => p.id === moveProductId) || null;
  const parsedMoveQty = Number(moveQty) || 0;
  const parsedLooseUnits =
    moveType === 'AJUSTE' && moveUnit === 'pallet'
      ? Math.max(0, Number(moveLooseUnits) || 0)
      : 0;

  function saveMinStockUnitForSku(productSku: string, unit: 'un.' | 'pallet') {
    const key = String(productSku || '').trim().toUpperCase();
    if (!key) return;
    setMinStockUnits((prev) => {
      const next: Record<string, 'un.' | 'pallet'> = { ...prev, [key]: unit };
      try {
        window.localStorage.setItem(MIN_STOCK_UNITS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        return next;
      }
      return next;
    });
  }

  function getProjectedStock(
    product: Product | null,
    type: 'ENTRADA' | 'SALIDA' | 'AJUSTE',
    qty: number
  ) {
    if (!product) return null;
    if (type === 'ENTRADA') return product.stock + qty;
    if (type === 'SALIDA') return Math.max(0, product.stock - qty);
    return Math.max(0, qty);
  }

  const getProductUnit = useCallback(
    (product: Product): 'un.' | 'pallet' => {
      const skuKey = String(product.sku || '').toUpperCase();
      const sameSkuIds = new Set(
        products
          .filter((p) => !p.is_deleted && String(p.sku || '').toUpperCase() === skuKey)
          .map((p) => p.id)
      );
      const hasPalletBatch = batches.some(
        (b) => sameSkuIds.has(b.product_id) && b.unit_type === 'pallet' && b.quantity > 0
      );
      if (hasPalletBatch) return 'pallet';

      const hasPalletMovement = movements.some(
        (m) => sameSkuIds.has(m.product_id) && /pallet/i.test(m.note || '')
      );
      return hasPalletMovement ? 'pallet' : 'un.';
    },
    [products, batches, movements]
  );

  function getProductMinUnit(product: Product): 'un.' | 'pallet' {
    const skuKey = String(product.sku || '').trim().toUpperCase();
    if (minStockUnits[skuKey]) {
      return minStockUnits[skuKey];
    }
    return getProductUnit(product);
  }

  const handleRfScan = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim().toUpperCase();
      if (!code) return;
      setRfLastCode(code);
      setError('');
      setSuccessMsg('');

      const matched = products.find(
        (p) => !p.is_deleted && p.sku.trim().toUpperCase() === code
      );

      if (rfQuickMode === 'delete') {
        if (!isAdmin) {
          setError(`RF ${code}: solo administradores pueden eliminar productos.`);
          return;
        }
        if (!matched) {
          setError(`RF ${code}: no existe un producto activo con ese SKU.`);
          return;
        }
        setPendingRfDeleteProduct({
          id: matched.id,
          sku: matched.sku,
          name: matched.name,
        });
        return;
      }

      if (!matched) {
        setSearchTerm(code);
        setSku(code);
        setSuccessMsg(`RF ${code}: SKU no encontrado; listo para crear producto.`);
        setTimeout(() => nameInputRef.current?.focus(), 50);
        return;
      }

      setMoveProductId(matched.id);
      setSearchTerm(matched.sku);
      setMoveUnit(getProductUnit(matched));
      if (matched.expiration_date) {
        setMoveExpirationDate(matched.expiration_date);
      }
      setMoveManufacturedDate(
        isValidManufacturedDate(matched.manufactured_date)
          ? matched.manufactured_date || ''
          : ''
      );

      if (rfQuickMode === 'entrada') {
        setMoveType('ENTRADA');
        setMoveReason(MOVEMENT_REASONS.ENTRADA[0]);
        setMoveQty('1');
      } else if (rfQuickMode === 'salida') {
        setMoveType('SALIDA');
        setMoveReason(MOVEMENT_REASONS.SALIDA[0]);
        setMoveQty('1');
      }

      setSuccessMsg(`RF ${code}: seleccionado ${matched.sku} — ${matched.name}.`);
    },
    [products, rfQuickMode, isAdmin, getProductUnit]
  );

  useRfScanner({
    enabled: Boolean(
      profile?.organization_id &&
        warehouseId &&
        !pendingRfDeleteProduct &&
        !showScanner &&
        !showNewWarehouseModal &&
        !editingWarehouse &&
        !showTeamModal &&
        !showProfileModal
    ),
    onScan: handleRfScan,
  });

  function getBatchSummaryByProduct(product: Product): {
    items: BatchItem[];
    untrackedQty: number;
    hasDbBatches: boolean;
    overridePalletQty?: number;
    overrideUnitQty?: number;
  } {
    const skuKey = String(product.sku || '').toUpperCase();
    const sameSkuIds = new Set(
      products
        .filter((p) => !p.is_deleted && String(p.sku || '').toUpperCase() === skuKey)
        .map((p) => p.id)
    );

    const dbBatches = batches.filter((b) => sameSkuIds.has(b.product_id) && b.quantity > 0);
    if (dbBatches.length > 0) {
      const items: BatchItem[] = dbBatches.map((b) => {
        const rawUnit: 'un.' | 'pallet' = b.unit_type === 'pallet' ? 'pallet' : 'un.';
        return {
          dateKey: b.expiration_date || 'sin-vencimiento',
          qty: b.quantity,
          unit: formatUnitLabel(b.quantity, rawUnit),
          rawUnit,
        };
      });
      return { items, untrackedQty: 0, hasDbBatches: true };
    }

    const byDate = new Map<string, { qty: number; unit: 'un.' | 'pallet' }>();
    let latestMixedAdjust: { pallets: number; units: number } | null = null;

    const chronoMovements = movements
      .filter((m) => sameSkuIds.has(m.product_id))
      .slice()
      .reverse();

    chronoMovements.forEach((m) => {
      const mixed = m.type === 'AJUSTE' ? extractMixedAdjustFromNote(m.note) : null;
      if (mixed) {
        latestMixedAdjust = mixed;
      }

      const batchDate = extractExpirationFromNote(m.note);
      if (!batchDate) return;

      const unit = extractUnitFromNote(m.note);
      const current = byDate.get(batchDate) ?? { qty: 0, unit };

      if (m.type === 'ENTRADA') {
        const nextUnit = current.qty === 0 ? unit : current.unit;
        byDate.set(batchDate, { qty: current.qty + m.quantity, unit: nextUnit });
      } else if (m.type === 'SALIDA') {
        const nextQty = Math.max(0, current.qty - m.quantity);
        byDate.set(batchDate, { qty: nextQty, unit: current.unit });
      } else {
        const anchoredQty = Math.max(0, m.quantity);
        byDate.set(batchDate, { qty: anchoredQty, unit });
      }
    });

    const entries = Array.from(byDate.entries())
      .filter(([, data]) => data.qty > 0)
      .sort((a, b) => a[0].localeCompare(b[0]));

    let remainingStock = Math.max(0, product.stock);
    const clampedEntries: Array<[string, { qty: number; unit: 'un.' | 'pallet' }]> = [];

    for (const [dateKey, data] of entries) {
      if (remainingStock <= 0) break;
      const take = Math.min(data.qty, remainingStock);
      clampedEntries.push([dateKey, { qty: take, unit: data.unit }]);
      remainingStock -= take;
    }

    const untrackedQty = Math.max(0, remainingStock);

    const items: BatchItem[] = clampedEntries.map(([dateKey, data]) => ({
      dateKey,
      qty: data.qty,
      unit: formatUnitLabel(data.qty, data.unit),
      rawUnit: data.unit,
    }));

    return {
      items,
      untrackedQty,
      hasDbBatches: false,
      overridePalletQty: latestMixedAdjust
        ? (latestMixedAdjust as { pallets: number; units: number }).pallets
        : undefined,
      overrideUnitQty: latestMixedAdjust
        ? (latestMixedAdjust as { pallets: number; units: number }).units
        : undefined,
    };
  }

  function getProductValuation(product: Product): {
    effectivePalletPrice: number;
    palletQty: number;
    unitQty: number;
    equivalentUnits: number;
    totalValue: number;
    riskPallets: number;
    riskUnits: number;
  } {
    const unitsPerPallet = Math.max(1, Number(product.units_per_pallet) || 1);
    const unitPrice = Math.max(0, Number(product.sale_price) || 0);
    const explicitPalletPrice = Math.max(0, Number(product.pallet_price) || 0);
    const effectivePalletPrice =
      explicitPalletPrice > 0 ? explicitPalletPrice : unitPrice * unitsPerPallet;

    const batch = getBatchSummaryByProduct(product);
    let palletQty = 0;
    let unitQty = 0;
    let riskPallets = 0;
    let riskUnits = 0;

    if (batch.items.length > 0) {
      batch.items.forEach((item) => {
        if (item.rawUnit === 'pallet') palletQty += item.qty;
        else unitQty += item.qty;

        if (item.dateKey !== 'sin-vencimiento') {
          const expInfo = getExpirationInfo(item.dateKey);
          if (expInfo.isUrgent) {
            if (item.rawUnit === 'pallet') riskPallets += item.qty;
            else riskUnits += item.qty;
          }
        }
      });
      unitQty += batch.untrackedQty;
    } else if (getProductUnit(product) === 'pallet') {
      palletQty = product.stock;
      const expInfo = getExpirationInfo(product.expiration_date);
      if (expInfo.isUrgent) riskPallets = product.stock;
    } else {
      unitQty = product.stock;
      const expInfo = getExpirationInfo(product.expiration_date);
      if (expInfo.isUrgent) riskUnits = product.stock;
    }

    if (
      !batch.hasDbBatches &&
      batch.overridePalletQty !== undefined &&
      batch.overrideUnitQty !== undefined
    ) {
      palletQty = batch.overridePalletQty;
      unitQty = batch.overrideUnitQty;
    }

    const equivalentUnits = palletQty * unitsPerPallet + unitQty;
    const totalValue = palletQty * effectivePalletPrice + unitQty * unitPrice;

    return {
      effectivePalletPrice,
      palletQty,
      unitQty,
      equivalentUnits,
      totalValue,
      riskPallets,
      riskUnits,
    };
  }

  async function fetchProductsWithStock(whId: string) {
    const { data: productsData, error: prodError } = await supabase
      .from('products')
      .select(
        'id, sku, name, sale_price, pallet_price, units_per_pallet, min_stock, manufactured_date, expiration_date, is_deleted'
      )
      .eq('warehouse_id', whId)
      .order('created_at', { ascending: false });

    if (prodError) {
      setError(prodError.message);
      return;
    }

    const { data: levelsData } = await supabase
      .from('inventory_levels')
      .select('product_id, quantity')
      .eq('warehouse_id', whId);

    const stockMap = new Map<string, number>();
    (levelsData || []).forEach((lvl) => {
      stockMap.set(lvl.product_id, lvl.quantity);
    });

    const skuTotals = new Map<string, number>();
    (productsData || []).forEach((p) => {
      if (p.is_deleted) return;
      const key = String(p.sku || '').toUpperCase();
      skuTotals.set(key, (skuTotals.get(key) ?? 0) + (stockMap.get(p.id) ?? 0));
    });

    const merged: Product[] = (productsData || []).map((p) => {
      const key = String(p.sku || '').toUpperCase();
      const ownStock = stockMap.get(p.id) ?? 0;
      return {
        ...p,
        sale_price: Number(p.sale_price) || 0,
        pallet_price: Number(p.pallet_price) || 0,
        units_per_pallet: Math.max(1, Number(p.units_per_pallet) || 1),
        manufactured_date: isValidManufacturedDate(p.manufactured_date)
          ? p.manufactured_date
          : null,
        expiration_date: p.expiration_date || null,
        is_deleted: Boolean(p.is_deleted),
        stock: p.is_deleted ? ownStock : skuTotals.get(key) ?? ownStock,
      };
    });

    setProducts(merged);
  }

  async function fetchMovements(whId: string) {
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'get_warehouse_movements_audit',
      {
        p_warehouse_id: whId,
        p_limit: 200,
      }
    );

    if (!rpcError && Array.isArray(rpcData)) {
      setMovements(rpcData as MovementRow[]);
      return;
    }

    const { data, error: movError } = await supabase
      .from('movements')
      .select('id, product_id, type, quantity, note, created_at, user_id')
      .eq('warehouse_id', whId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (!movError && data) {
      setMovements(
        (data as MovementRow[]).map((row) => ({
          ...row,
          actor_name:
            row.user_id && row.user_id === userId
              ? profile?.full_name || 'Tú'
              : 'Usuario del sistema',
        }))
      );
    }
  }

  async function fetchBatches(whId: string) {
    const { data, error: batchError } = await supabase
      .from('inventory_batches')
      .select('id, product_id, unit_type, quantity, manufactured_date, expiration_date')
      .eq('warehouse_id', whId)
      .gt('quantity', 0)
      .order('expiration_date', { ascending: true });

    if (!batchError && data) {
      setBatches(data as InventoryBatchRow[]);
    }
  }

  async function fetchTeamMembers(orgId: string) {
    setLoadingTeam(true);
    const { data, error: teamError } = await supabase
      .from('profiles')
      .select('id, full_name, role, warehouse_id')
      .eq('organization_id', orgId)
      .order('full_name', { ascending: true });

    if (!teamError && data) {
      setTeamMembers(data as TeamMember[]);
    } else if (teamError) {
      setError(`No se pudo cargar el equipo: ${teamError.message}`);
    }
    setLoadingTeam(false);
  }

  async function handleUpdateTeamMemberAssignment(
    member: TeamMember,
    nextWarehouseId: string,
    nextRole: string
  ) {
    setError('');
    setSuccessMsg('');
    setUpdatingMemberId(member.id);

    const normalizedWarehouseId = nextWarehouseId ? nextWarehouseId : null;
    const normalizedRole = nextRole === 'admin' ? 'admin' : 'operator';

    const { data, error: rpcError } = await supabase.rpc(
      'update_team_member_assignment',
      {
        p_member_id: member.id,
        p_warehouse_id: normalizedWarehouseId,
        p_role: normalizedRole,
      }
    );

    if (rpcError) {
      setError(rpcError.message);
    } else if (!data?.ok) {
      setError(data?.error || 'No se pudo actualizar la asignación del usuario.');
    } else {
      setTeamMembers((prev) =>
        prev.map((m) =>
          m.id === member.id
            ? { ...m, warehouse_id: normalizedWarehouseId, role: normalizedRole }
            : m
        )
      );
      const whName =
        warehouses.find((w) => w.id === normalizedWarehouseId)?.name ||
        'Sin bodega asignada';
      setSuccessMsg(
        `Asignación actualizada para "${member.full_name || 'Usuario'}": ${formatRoleLabel(
          normalizedRole
        )} · ${whName}.`
      );
    }
    setUpdatingMemberId('');
  }

  async function handleRemoveTeamMember(member: TeamMember) {
    const label = member.full_name || 'este usuario';
    const confirmed = window.confirm(
      `¿Eliminar a "${label}" de tu empresa? Perderá acceso de inmediato (el historial de movimientos se conserva).`
    );
    if (!confirmed) return;

    setError('');
    setSuccessMsg('');
    setRemovingMemberId(member.id);

    const { data, error: rpcError } = await supabase.rpc('remove_team_member', {
      p_member_id: member.id,
    });

    if (rpcError) {
      setError(rpcError.message);
    } else if (!data?.ok) {
      setError(data?.error || 'No se pudo eliminar al usuario.');
    } else {
      setTeamMembers((prev) => prev.filter((m) => m.id !== member.id));
      setSuccessMsg(`Usuario "${label}" eliminado de la empresa.`);
    }
    setRemovingMemberId('');
  }

  async function loadWarehouseData(whId: string) {
    if (profile && !isAdmin && profile.warehouse_id && whId !== profile.warehouse_id) {
      setError('No tienes permiso para acceder a otra bodega.');
      return;
    }
    setWarehouseId(whId);
    setMoveProductId('');
    setSelectedQr(null);
    setSelectedBatchProduct(null);
    setSearchTerm('');
    setStatusFilter('ALL');
    setMovementReasonFilter('ALL');
    await Promise.all([
      fetchProductsWithStock(whId),
      fetchMovements(whId),
      fetchBatches(whId),
    ]);
  }

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
          window.location.href = '/login';
          return;
        }

        if (!active) return;
        setUserId(user.id);
        const rawEmail = user.email || '';
        setAuthEmailRaw(rawEmail);
        const cleanUserEmail = isSyntheticRutEmail(rawEmail) ? '' : rawEmail;
        setUserEmail(cleanUserEmail);

        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('organization_id, warehouse_id, full_name, role, rut, phone, address, birth_date')
          .eq('id', user.id)
          .maybeSingle();

        if (profileError) {
          if (active) setError(profileError.message);
          return;
        }

        if (!profileData || !profileData.organization_id) {
          if (active) setLoading(false);
          return;
        }

        const profRole = String(profileData.role || '').toLowerCase().trim();
        const userIsAdmin =
          profRole === 'admin' || profRole === 'owner' || profRole === 'administrador';

        let orgName = 'Mi Empresa';
        const { data: orgData } = await supabase
          .from('organizations')
          .select('name')
          .eq('id', profileData.organization_id)
          .maybeSingle();
        if (orgData?.name) orgName = orgData.name;

        let whQuery = supabase
          .from('warehouses')
          .select('id, name')
          .eq('organization_id', profileData.organization_id)
          .order('created_at', { ascending: true });

        if (!userIsAdmin && profileData.warehouse_id) {
          whQuery = whQuery.eq('id', profileData.warehouse_id);
        }

        const { data: whList } = await whQuery;

        if (active) {
          setProfile({
            ...profileData,
            org_name: orgName,
          });
          setOrgNameInput(orgName);
          setProfileFullName(profileData.full_name || '');
          setProfilePhone(profileData.phone || '');
          setProfileAddress(profileData.address || '');
          setProfileBirthDate(profileData.birth_date || '');
          setProfileEmailInput(cleanUserEmail);

          const list = (whList || []) as WarehouseItem[];
          setWarehouses(list);

          const targetWhId = userIsAdmin
            ? list[0]?.id || ''
            : profileData.warehouse_id || '';

          if (targetWhId) {
            setWarehouseId(targetWhId);
            setInviteWarehouseId(targetWhId);
            await Promise.all([
              fetchProductsWithStock(targetWhId),
              fetchMovements(targetWhId),
              fetchBatches(targetWhId),
            ]);
          } else {
            setError('No tienes una bodega asignada. Contacta a tu administrador.');
          }
        }
      } catch (err) {
        if (active) {
          const message =
            err instanceof Error ? err.message : 'Error inesperado cargando el inventario.';
          setError(message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  async function handleCreateOrganizationAndWarehouse(e: React.FormEvent) {
    e.preventDefault();
    const orgClean = newOrgName.trim();
    const whClean = newInitialWhName.trim();
    if (!orgClean || !whClean) return;

    setError('');
    setSuccessMsg('');
    setCreatingOrg(true);

    const { data, error: rpcError } = await supabase.rpc(
      'create_organization_and_warehouse',
      {
        p_org_name: orgClean,
        p_warehouse_name: whClean,
      }
    );

    if (rpcError) {
      setError(rpcError.message);
      setCreatingOrg(false);
      return;
    }

    if (!data?.ok) {
      setError(data?.error || 'No se pudo crear la empresa.');
      setCreatingOrg(false);
      return;
    }

    window.location.reload();
  }

  async function handleCreateWarehouse(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.organization_id || !isAdmin) return;
    const cleanName = newWarehouseName.trim();
    if (!cleanName) return;

    setError('');
    setSuccessMsg('');
    setCreatingWarehouse(true);

    const { data, error: whError } = await supabase
      .from('warehouses')
      .insert({
        organization_id: profile.organization_id,
        name: cleanName,
      })
      .select('id, name')
      .single();

    if (whError || !data) {
      setError(whError?.message || 'No se pudo crear la bodega.');
      setCreatingWarehouse(false);
      return;
    }

    const nextList = [...warehouses, data as WarehouseItem];
    setWarehouses(nextList);
    setInviteWarehouseId(data.id);
    setNewWarehouseName('');
    setShowNewWarehouseModal(false);
    setCreatingWarehouse(false);
    await loadWarehouseData(data.id);
    setSuccessMsg(`Bodega "${data.name}" creada y seleccionada.`);
  }

  async function handleUpdateWarehouseName(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.organization_id || !isAdmin || !warehouseId) return;
    const cleanName = warehouseNameInput.trim();
    if (!cleanName) return;

    setError('');
    setSuccessMsg('');
    setSavingWarehouse(true);

    const { error: whError } = await supabase
      .from('warehouses')
      .update({ name: cleanName })
      .eq('id', warehouseId);

    if (whError) {
      setError(`No se pudo actualizar la bodega: ${whError.message}`);
    } else {
      setWarehouses((prev) =>
        prev.map((w) => (w.id === warehouseId ? { ...w, name: cleanName } : w))
      );
      setEditingWarehouse(false);
      setSuccessMsg(`Nombre de bodega actualizado a "${cleanName}".`);
    }
    setSavingWarehouse(false);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;
    const cleanName = profileFullName.trim();
    if (!cleanName) {
      setError('El nombre completo es obligatorio.');
      return;
    }

    const rawEmailInput = profileEmailInput.trim().toLowerCase();
    const currentCleanEmail = isSyntheticRutEmail(userEmail)
      ? ''
      : userEmail.trim().toLowerCase();
    const currentAuthIsSynthetic = isSyntheticRutEmail(authEmailRaw);

    if (rawEmailInput && !isValidRealEmail(rawEmailInput)) {
      setError('Ingresa un correo electrónico real válido (o déjalo vacío si solo usas RUT).');
      return;
    }

    const wantsEmailChange =
      Boolean(rawEmailInput) &&
      !currentAuthIsSynthetic &&
      rawEmailInput !== currentCleanEmail;

    const wantsPasswordChange = Boolean(
      profileCurrentPassword || profileNewPassword || profileConfirmPassword
    );

    if (wantsPasswordChange) {
      if (!profileCurrentPassword) {
        setError('Ingresa tu contraseña actual para poder cambiarla.');
        return;
      }
      const strongError = validateStrongPassword(profileNewPassword);
      if (strongError) {
        setError(strongError);
        return;
      }
      if (profileNewPassword !== profileConfirmPassword) {
        setError('La nueva contraseña y su confirmación no coinciden.');
        return;
      }
    }

    setError('');
    setSuccessMsg('');
    setSavingProfile(true);

    const { data, error: rpcError } = await supabase.rpc('update_own_profile', {
      p_full_name: cleanName,
      p_phone: profilePhone.trim() || null,
      p_address: profileAddress.trim() || null,
      p_birth_date: profileBirthDate.trim() || null,
    });

    if (rpcError || !data?.ok) {
      setError(rpcError?.message || data?.error || 'No se pudo actualizar tu perfil.');
      setSavingProfile(false);
      return;
    }

    if (wantsPasswordChange) {
      const loginEmailForVerify =
        authEmailRaw ||
        userEmail ||
        (profile?.rut ? `${cleanRut(profile.rut).toLowerCase()}@rut.dstock.local` : '');

      if (!loginEmailForVerify) {
        setError('No se pudo verificar la cuenta actual para cambiar la contraseña.');
        setSavingProfile(false);
        return;
      }

      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: loginEmailForVerify,
        password: profileCurrentPassword,
      });

      if (verifyError) {
        setError('La contraseña actual es incorrecta.');
        setSavingProfile(false);
        return;
      }
    }

    const authPatch: { email?: string; password?: string } = {};
    if (wantsEmailChange && isValidRealEmail(rawEmailInput)) {
      authPatch.email = rawEmailInput;
    }
    if (wantsPasswordChange) {
      authPatch.password = profileNewPassword;
    }

    if (Object.keys(authPatch).length > 0) {
      const { error: authError } = await supabase.auth.updateUser(authPatch);
      if (authError) {
        setError(`Datos guardados, pero no se pudo actualizar tu acceso: ${authError.message}`);
        setSavingProfile(false);
        return;
      }
      if (authPatch.email) {
        setUserEmail(authPatch.email);
        setAuthEmailRaw(authPatch.email);
      }
    }

    setProfile((prev) =>
      prev
        ? {
            ...prev,
            full_name: cleanName,
            phone: profilePhone.trim() || null,
            address: profileAddress.trim() || null,
            birth_date: profileBirthDate.trim() || null,
          }
        : prev
    );
    setProfileCurrentPassword('');
    setProfileNewPassword('');
    setProfileConfirmPassword('');
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmNewPassword(false);
    setShowProfileModal(false);
    setSavingProfile(false);
    setSuccessMsg(
      wantsEmailChange && currentAuthIsSynthetic
        ? 'Perfil actualizado. Tu cuenta usa acceso por RUT; para vincular un correo real, consúltalo con soporte.'
        : authPatch.email
        ? 'Perfil actualizado. Si cambiaste tu correo, revisa tu bandeja para confirmar.'
        : wantsPasswordChange
        ? 'Perfil y contraseña actualizados correctamente.'
        : 'Perfil actualizado correctamente.'
    );
  }

  async function handleLogout() {
    try {
      await supabase.auth.signOut();
    } finally {
      window.location.href = '/login';
    }
  }

  async function handleGenerateInviteCode() {
    if (!profile?.organization_id || !isAdmin) return;
    const targetWhId = inviteWarehouseId || warehouseId;
    if (!targetWhId) {
      setError('Selecciona una bodega para asignar al invitado.');
      return;
    }

    setError('');
    setSuccessMsg('');
    setGeneratingCode(true);
    setCopiedCode(false);

    const randomPart = Math.random().toString(36).substring(2, 6).toUpperCase();
    const code = `DST-${randomPart}`;

    const { error: invError } = await supabase.from('team_invites').insert({
      organization_id: profile.organization_id,
      warehouse_id: targetWhId,
      code,
      role: inviteRole,
      created_by: userId,
    });

    if (invError) {
      setError(`No se pudo generar el código: ${invError.message}`);
    } else {
      const whName = warehouses.find((w) => w.id === targetWhId)?.name || 'bodega';
      setGeneratedCode(code);
      setSuccessMsg(
        `Código ${code} generado para ${whName}. Válido por 24 horas (un solo uso).`
      );
    }
    setGeneratingCode(false);
  }

  async function handleCopyCode() {
    if (!generatedCode) return;
    await navigator.clipboard.writeText(generatedCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  async function handleRedeemInvite(e: React.FormEvent) {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (!clean) return;

    setError('');
    setSuccessMsg('');
    setJoining(true);

    const { data, error: rpcError } = await supabase.rpc('redeem_team_invite', {
      invite_code: clean,
    });

    if (rpcError) {
      setError(rpcError.message);
      setJoining(false);
      return;
    }

    if (!data?.ok) {
      setError(data?.error || 'Código inválido o vencido.');
      setJoining(false);
      return;
    }

    window.location.reload();
  }

  async function handleUpdateOrganizationName(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.organization_id || !isAdmin) return;
    const cleanName = orgNameInput.trim();
    if (!cleanName) return;

    setError('');
    setSuccessMsg('');
    setSavingOrg(true);

    const { error: orgError } = await supabase
      .from('organizations')
      .update({ name: cleanName })
      .eq('id', profile.organization_id);

    if (orgError) {
      setError(`No se pudo actualizar la empresa: ${orgError.message}`);
    } else {
      setProfile((prev) => (prev ? { ...prev, org_name: cleanName } : prev));
      setEditingOrg(false);
      setSuccessMsg(`Nombre de empresa actualizado a "${cleanName}".`);
    }
    setSavingOrg(false);
  }

  function handleQrScanned(code: string) {
    setShowScanner(false);
    const cleanCode = code.trim().toUpperCase();
    const found = products.find((p) => !p.is_deleted && p.sku.toUpperCase() === cleanCode);

    if (scannerMode === 'create') {
      if (found) {
        setSelectedQr(found);
        setMoveProductId(found.id);
        setMoveUnit(getProductUnit(found));
        setMoveExpirationDate(found.expiration_date || '');
        setMoveManufacturedDate(
          isValidManufacturedDate(found.manufactured_date)
            ? found.manufactured_date || ''
            : ''
        );
        setError('');
        setSuccessMsg(
          `El código "${found.sku}" ya existe (${found.name}). Lo seleccioné para movimientos.`
        );
        return;
      }
      setSku(cleanCode);
      setError('');
      setSuccessMsg(`Código "${cleanCode}" listo. Ingresa el nombre (vencimiento opcional).`);
      setTimeout(() => nameInputRef.current?.focus(), 50);
      return;
    }

    if (found) {
      setMoveProductId(found.id);
      setMoveUnit(getProductUnit(found));
      setMoveExpirationDate(found.expiration_date || '');
      setMoveManufacturedDate(
        isValidManufacturedDate(found.manufactured_date)
          ? found.manufactured_date || ''
          : ''
      );
      setSelectedQr(found);
      setError('');
      setSuccessMsg(`Producto detectado: ${found.sku} — ${found.name}`);
    } else {
      setSuccessMsg('');
      setError(`No se encontró ningún producto activo con código "${cleanCode}".`);
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.organization_id || !warehouseId) return;
    setError('');
    setSuccessMsg('');

    setSaving(true);
    const cleanSku = sku.trim().toUpperCase();
    const parsedInitialStock = Math.max(0, Number(initialStock) || 0);
    const parsedUnitsPerPallet = Math.max(1, Number(unitsPerPallet) || 1);
    const parsedUnitPrice = isAdmin ? Math.max(0, Number(salePrice) || 0) : 0;
    const parsedPalletPrice = isAdmin ? Math.max(0, Number(palletPrice) || 0) : 0;
    const expValue = expirationDate.trim() ? expirationDate.trim() : null;
    const expDMY = expValue ? formatDateDMY(expValue) : 'Sin vencimiento';
    const validFab = isValidManufacturedDate(manufacturedDate) ? manufacturedDate : null;
    const initUnitLabel = formatCatalogUnitLabel(parsedInitialStock, createUnit);

    const { data, error: insertError } = await supabase
      .from('products')
      .insert({
        organization_id: profile.organization_id,
        warehouse_id: warehouseId,
        sku: cleanSku,
        name: name.trim(),
        sale_price: parsedUnitPrice,
        pallet_price: parsedPalletPrice,
        units_per_pallet: parsedUnitsPerPallet,
        min_stock: Number(minStock) || 5,
        manufactured_date: validFab,
        expiration_date: expValue,
        is_deleted: false,
      })
      .select(
        'id, sku, name, sale_price, pallet_price, units_per_pallet, min_stock, manufactured_date, expiration_date, is_deleted'
      )
      .single();

    if (insertError) {
      setError(insertError.message);
      setSaving(false);
      return;
    }

    if (data) {
      saveMinStockUnitForSku(cleanSku, minStockUnit);

      if (parsedInitialStock > 0 && warehouseId) {
        const { error: rpcError } = await supabase.rpc('register_batch_entry', {
          p_org_id: profile.organization_id,
          p_warehouse_id: warehouseId,
          p_product_id: data.id,
          p_unit_type: createUnit === 'pallet' ? 'pallet' : 'unit',
          p_quantity: parsedInitialStock,
          p_expiration_date: expValue,
          p_manufactured_date: validFab,
          p_note: 'Motivo: Ingreso de lote · Stock inicial',
        });

        if (rpcError) {
          setError(`Producto creado, pero falló el stock inicial: ${rpcError.message}`);
          setSaving(false);
          return;
        }
      }

      await Promise.all([
        fetchProductsWithStock(warehouseId),
        fetchMovements(warehouseId),
        fetchBatches(warehouseId),
      ]);

      setSku('');
      setName('');
      setSalePrice('');
      setPalletPrice('');
      setUnitsPerPallet('1');
      setMinStock('5');
      setMinStockUnit('un.');
      setInitialStock('0');
      setCreateUnit('un.');
      setManufacturedDate('');
      setExpirationDate('');
      skuInputRef.current?.focus();
      setSuccessMsg(
        parsedInitialStock > 0
          ? `Sistema: Producto ${data.sku} creado con +${parsedInitialStock} ${initUnitLabel} · ${expDMY}.`
          : `Sistema: Producto ${data.sku} creado correctamente.`
      );
    }
    setSaving(false);
  }

  function openEditModal(product: Product) {
    if (!isAdmin) return;
    setEditingProduct(product);
    setEditSku(product.sku);
    setEditName(product.name);
    setEditPrice(String(product.sale_price));
    setEditPalletPrice(String(product.pallet_price || 0));
    setEditUnitsPerPallet(String(Math.max(1, product.units_per_pallet || 1)));
    setEditMinStock(String(product.min_stock));
    setEditMinStockUnit(getProductMinUnit(product));
    setEditManufacturedDate(
      isValidManufacturedDate(product.manufactured_date)
        ? product.manufactured_date || ''
        : ''
    );
    setEditExpirationDate(product.expiration_date || '');
    setError('');
    setSuccessMsg('');
  }

  async function handleUpdateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProduct || !isAdmin) return;
    setError('');
    setSuccessMsg('');

    setUpdating(true);
    const cleanSku = editSku.trim().toUpperCase();
    const validFab = isValidManufacturedDate(editManufacturedDate)
      ? editManufacturedDate
      : null;
    const expValue = editExpirationDate.trim() ? editExpirationDate.trim() : null;

    const { data, error: updateError } = await supabase
      .from('products')
      .update({
        sku: cleanSku,
        name: editName.trim(),
        sale_price: Math.max(0, Number(editPrice) || 0),
        pallet_price: Math.max(0, Number(editPalletPrice) || 0),
        units_per_pallet: Math.max(1, Number(editUnitsPerPallet) || 1),
        min_stock: Number(editMinStock) || 0,
        manufactured_date: validFab,
        expiration_date: expValue,
      })
      .eq('id', editingProduct.id)
      .select(
        'id, sku, name, sale_price, pallet_price, units_per_pallet, min_stock, manufactured_date, expiration_date, is_deleted'
      )
      .single();

    if (updateError) {
      setError(updateError.message);
    } else if (data) {
      saveMinStockUnitForSku(cleanSku, editMinStockUnit);
      await fetchProductsWithStock(warehouseId);
      setEditingProduct(null);
      setSuccessMsg(`Sistema: Producto ${data.sku} actualizado correctamente.`);
    }
    setUpdating(false);
  }

  async function handleRegisterMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.organization_id || !warehouseId || !moveProductId) return;
    setError('');
    setSuccessMsg('');

    const qty = Number(moveQty);
    if (Number.isNaN(qty) || (moveType === 'AJUSTE' ? qty < 0 : qty <= 0)) {
      setError(
        moveType === 'AJUSTE'
          ? 'La cantidad ajustada debe ser 0 o mayor.'
          : 'La cantidad debe ser mayor a 0.'
      );
      return;
    }

    const cleanNote = moveNote.trim();
    if (!cleanNote) {
      setError('La nota o motivo es obligatoria para cualquier movimiento.');
      return;
    }

    setMoving(true);

    const currentProd = products.find((p) => p.id === moveProductId);
    const expValue = moveExpirationDate.trim() ? moveExpirationDate.trim() : null;
    const expDMY = expValue ? formatDateDMY(expValue) : 'Sin vencimiento';
    const validFab = isValidManufacturedDate(moveManufacturedDate)
      ? moveManufacturedDate
      : null;
    const detectedUnit: 'un.' | 'pallet' =
      moveUnit === 'pallet' || /pallet/i.test(cleanNote) ? 'pallet' : 'un.';
    const unitLabel = formatCatalogUnitLabel(qty, detectedUnit);
    const reasonTag = `Motivo: ${moveReason}`;
    const hasDbBatches = batches.some((b) => b.product_id === moveProductId && b.quantity > 0);
    const looseUnits =
      moveType === 'AJUSTE' && detectedUnit === 'pallet'
        ? Math.max(0, Number(moveLooseUnits) || 0)
        : 0;

    if (moveType === 'ENTRADA') {
      const { error: rpcError } = await supabase.rpc('register_batch_entry', {
        p_org_id: profile.organization_id,
        p_warehouse_id: warehouseId,
        p_product_id: moveProductId,
        p_unit_type: detectedUnit === 'pallet' ? 'pallet' : 'unit',
        p_quantity: qty,
        p_expiration_date: expValue,
        p_manufactured_date: validFab,
        p_note: `${reasonTag} · ${cleanNote}`,
      });

      if (rpcError) {
        setError(rpcError.message);
        setMoving(false);
        return;
      }
    } else if (moveType === 'SALIDA' && hasDbBatches) {
      const { error: rpcError } = await supabase.rpc('register_fefo_exit', {
        p_org_id: profile.organization_id,
        p_warehouse_id: warehouseId,
        p_product_id: moveProductId,
        p_unit_type: detectedUnit === 'pallet' ? 'pallet' : 'unit',
        p_quantity: qty,
        p_note: `${reasonTag} · ${cleanNote}`,
      });

      if (rpcError) {
        setError(rpcError.message);
        setMoving(false);
        return;
      }
    } else if (moveType === 'AJUSTE') {
      const { error: palletRpcError } = await supabase.rpc('register_batch_adjustment', {
        p_org_id: profile.organization_id,
        p_warehouse_id: warehouseId,
        p_product_id: moveProductId,
        p_unit_type: detectedUnit === 'pallet' ? 'pallet' : 'unit',
        p_new_quantity: qty,
        p_expiration_date: expValue,
        p_manufactured_date: validFab,
        p_note:
          looseUnits > 0
            ? `${reasonTag} · ${cleanNote} (=${qty} pallets + ${looseUnits} un.)`
            : `${reasonTag} · ${cleanNote}`,
      });

      if (palletRpcError) {
        setError(palletRpcError.message);
        setMoving(false);
        return;
      }

      if (looseUnits > 0) {
        const { error: looseRpcError } = await supabase.rpc('register_batch_adjustment', {
          p_org_id: profile.organization_id,
          p_warehouse_id: warehouseId,
          p_product_id: moveProductId,
          p_unit_type: 'unit',
          p_new_quantity: looseUnits,
          p_expiration_date: expValue,
          p_manufactured_date: validFab,
          p_note: `${reasonTag} · ${cleanNote} (unidades sueltas)`,
        });

        if (looseRpcError) {
          setError(looseRpcError.message);
          setMoving(false);
          return;
        }
      }
    } else {
      const expPart = expValue ? ` · Venc: ${expDMY}` : '';
      const fabPart = validFab ? ` · Fab: ${formatDateDMY(validFab)}` : '';
      const finalNote = `-${qty} ${unitLabel} · ${reasonTag} · ${cleanNote}${expPart}${fabPart}`;
      const { error: moveError } = await supabase.from('movements').insert({
        organization_id: profile.organization_id,
        product_id: moveProductId,
        warehouse_id: warehouseId,
        user_id: userId,
        type: moveType,
        quantity: qty,
        note: finalNote,
      });

      if (moveError) {
        setError(moveError.message);
        setMoving(false);
        return;
      }
    }

    if (isAdmin && moveType === 'ENTRADA') {
      const patch: { expiration_date?: string; manufactured_date?: string } = {};
      if (!currentProd?.expiration_date && expValue) {
        patch.expiration_date = expValue;
      }
      if (validFab) {
        patch.manufactured_date = validFab;
      }
      if (Object.keys(patch).length > 0) {
        await supabase.from('products').update(patch).eq('id', moveProductId);
      }
    }

    await Promise.all([
      fetchProductsWithStock(warehouseId),
      fetchMovements(warehouseId),
      fetchBatches(warehouseId),
    ]);
    setMoveNote('');
    setMoveQty('1');
    setMoveLooseUnits('0');
    setMoveManufacturedDate('');
    setSuccessMsg(
      moveType === 'SALIDA'
        ? `Sistema: ${moveReason} registrada (-${qty} ${unitLabel} · FEFO).`
        : moveType === 'AJUSTE'
        ? looseUnits > 0
          ? `Sistema: ${moveReason} aplicada (${qty} ${unitLabel} + ${looseUnits} ${formatCatalogUnitLabel(looseUnits, 'un.')} · ${expDMY}).`
          : `Sistema: ${moveReason} aplicada en lote (${qty} ${unitLabel} · ${expDMY}).`
        : `Sistema: ${moveReason} registrada (+${qty} ${unitLabel} · ${expDMY}).`
    );
    setMoving(false);
  }

  async function handleToggleDeleteProduct(product: Product, skipConfirm = false) {
    if (!isAdmin) return;
    const newState = !product.is_deleted;
    if (newState && !skipConfirm) {
      const confirmed = window.confirm(
        `¿Deseas marcar "${product.sku} — ${product.name}" como ELIMINADO?`
      );
      if (!confirmed) return;
    }

    const { error: updError } = await supabase
      .from('products')
      .update({ is_deleted: newState })
      .eq('id', product.id);

    if (updError) {
      setError(updError.message);
    } else {
      await fetchProductsWithStock(warehouseId);
      if (newState && moveProductId === product.id) setMoveProductId('');
      setSuccessMsg(
        newState
          ? `Sistema: Producto ${product.sku} marcado como ELIMINADO.`
          : `Sistema: Producto ${product.sku} restaurado al catálogo.`
      );
    }
  }

  function getProductStatus(product: Product) {
    if (product.is_deleted) {
      return {
        label: 'ELIMINADO',
        className: 'bg-red-500/20 text-red-400 border border-red-500/30',
      };
    }

    const hasSalida = movements.some(
      (m) => m.product_id === product.id && m.type === 'SALIDA'
    );

    if (product.stock <= 0) {
      if (hasSalida) {
        return {
          label: 'VENDIDO',
          className: 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
        };
      }
      return {
        label: 'SIN STOCK',
        className: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
      };
    }

    const minUnit = getProductMinUnit(product);
    const valuation = getProductValuation(product);
    const thresholdQty =
      minUnit === 'pallet' ? valuation.palletQty : valuation.unitQty;
    const hasSplitUnits = valuation.palletQty > 0 && valuation.unitQty > 0;
    const effectiveStockForAlert = hasSplitUnits ? thresholdQty : product.stock;

    if (effectiveStockForAlert <= product.min_stock) {
      return {
        label: 'STOCK BAJO',
        className: 'bg-yellow-500/15 text-yellow-300 border border-yellow-500/30',
      };
    }

    return {
      label: 'DISPONIBLE',
      className: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
    };
  }

  function handleExportCatalogCsv() {
    const today = new Date().toISOString().slice(0, 10);
    const headers = isAdmin
      ? [
          'SKU',
          'Producto',
          'Estado',
          'Pallets',
          'Unidades sueltas',
          'Unidades por pallet',
          'Total equivalente (un.)',
          'Stock minimo',
          'Unidad minimo',
          'Vencimiento principal',
          'Precio unidad ($)',
          'Precio pallet ($)',
          'Valor total ($)',
        ]
      : [
          'SKU',
          'Producto',
          'Estado',
          'Pallets',
          'Unidades sueltas',
          'Unidades por pallet',
          'Total equivalente (un.)',
          'Stock minimo',
          'Unidad minimo',
          'Vencimiento principal',
        ];

    const rows = filteredProducts.map((p) => {
      const status = getProductStatus(p).label;
      const val = getProductValuation(p);
      const minUnit = getProductMinUnit(p);
      const base = [
        p.sku,
        p.name,
        status,
        val.palletQty,
        val.unitQty,
        p.units_per_pallet,
        val.equivalentUnits,
        p.min_stock,
        minUnit === 'pallet' ? 'pallets' : 'unidades',
        formatDateDMY(p.expiration_date),
      ];
      return isAdmin
        ? [
            ...base,
            Math.round(Number(p.sale_price) || 0),
            Math.round(val.effectivePalletPrice),
            Math.round(val.totalValue),
          ]
        : base;
    });

    downloadCsv(`dstock-catalogo-${today}.csv`, headers, rows);
  }

  function handleExportMovementsCsv() {
    const today = new Date().toISOString().slice(0, 10);
    const headers = [
      'Fecha',
      'Usuario',
      'SKU',
      'Producto',
      'Tipo',
      'Cantidad',
      'Unidad',
      'Nota',
    ];

    const rows = filteredMovements.map((m) => {
      const prod = products.find((p) => p.id === m.product_id);
      const movSign = getMovementSign(m.type, m.note);
      const movUnit = formatCatalogUnitLabel(m.quantity, extractUnitFromNote(m.note));
      return [
        new Date(m.created_at).toLocaleString('es-CL'),
        m.actor_name || 'Usuario del sistema',
        prod?.sku || 'ELIMINADO',
        prod?.name || 'Producto eliminado',
        m.type,
        `${movSign}${m.quantity}`,
        movUnit,
        cleanNoteText(m.note, m.type, m.quantity),
      ];
    });

    downloadCsv(`dstock-movimientos-${today}.csv`, headers, rows);
  }

  const activeProducts = products.filter((p) => !p.is_deleted);

  const inventoryTotals = activeProducts.reduce(
    (acc, p) => {
      const val = getProductValuation(p);
      acc.value += val.totalValue;
      acc.riskPallets += val.riskPallets;
      acc.riskUnits += val.riskUnits;
      acc.pallets += val.palletQty;
      acc.units += val.unitQty;
      acc.equivalentUnits += val.equivalentUnits;
      return acc;
    },
    { value: 0, riskPallets: 0, riskUnits: 0, pallets: 0, units: 0, equivalentUnits: 0 }
  );

  const filteredProducts = products.filter((p) => {
    const status = getProductStatus(p).label;
    if (statusFilter === 'DISPONIBLE') {
      if (p.is_deleted || p.stock <= 0) return false;
    } else if (statusFilter !== 'ALL' && status !== statusFilter) {
      return false;
    }

    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;

    const skuText = String(p.sku ?? '').toLowerCase();
    const nameText = String(p.name ?? '').toLowerCase();
    return skuText.includes(q) || nameText.includes(q);
  });

  const filteredMovements = movements.filter((m) => {
    if (movementReasonFilter === 'ALL') return true;
    const reason = extractReasonFromNote(m.note);
    if (!reason) return false;
    return reason.toLowerCase() === movementReasonFilter.toLowerCase();
  });

  if (loading) {
    return (
      <main className="min-h-screen bg-[#0B1218] text-slate-300 flex items-center justify-center">
        Cargando tu inventario...
      </main>
    );
  }

  if (!profile || !profile.organization_id) {
    return (
      <main className="relative min-h-screen bg-[#0B1218] text-slate-100 flex items-center justify-center p-6 overflow-x-hidden">
        <div
          aria-hidden="true"
          className="print:hidden pointer-events-none fixed inset-0 bg-cover bg-center opacity-20"
          style={{ backgroundImage: "url('/brand/dstock-bg.jpeg')" }}
        />
        <div
          aria-hidden="true"
          className="print:hidden pointer-events-none fixed inset-0 bg-gradient-to-b from-[#0B1218]/80 via-[#0B1218]/88 to-[#0B1218]/95"
        />
        <div className="relative z-10 bg-slate-900/95 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-5">
          <div className="space-y-1 text-center">
            <img
              src="/brand/dstock-logo.png"
              alt="DStock"
              className="h-12 w-auto mx-auto object-contain mb-2"
            />
            <h1 className="text-xl font-bold">Bienvenido a DStock</h1>
            <p className="text-sm text-slate-400">
              {onboardingTab === 'join'
                ? 'Ingresa el código de invitación que te entregó tu administrador para vincular tu cuenta.'
                : 'Crea tu propia empresa y bodega como Administrador.'}
            </p>
          </div>

          {onboardingTab === 'create' ? (
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 border border-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setOnboardingTab('create');
                  setError('');
                }}
                className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold bg-emerald-500 text-slate-950 cursor-pointer"
              >
                <Building2 className="w-4 h-4" />
                Crear mi empresa
              </button>
              <button
                type="button"
                onClick={() => {
                  setOnboardingTab('join');
                  setError('');
                }}
                className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                Unirme con código
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-semibold">
              <KeyRound className="w-4 h-4" />
              Vincular cuenta con código de administrador
            </div>
          )}

          {error && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-sm p-3 rounded-lg">
              {error}
            </div>
          )}

          {onboardingTab === 'create' ? (
            <form onSubmit={handleCreateOrganizationAndWarehouse} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Nombre de tu empresa
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Distribuidora Central"
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Nombre de tu primera bodega
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Bodega Principal"
                  value={newInitialWhName}
                  onChange={(e) => setNewInitialWhName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={creatingOrg || !newOrgName.trim() || !newInitialWhName.trim()}
                className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-semibold text-sm px-4 py-3 rounded-lg transition cursor-pointer"
              >
                {creatingOrg ? 'Creando empresa...' : 'Crear empresa y entrar como Admin'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRedeemInvite} className="space-y-4">
              <input
                type="text"
                required
                placeholder="Ej: DST-7K4M"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-3 text-center font-mono text-lg tracking-widest uppercase focus:outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={joining || !joinCode.trim()}
                className="w-full bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-slate-950 font-semibold text-sm px-4 py-3 rounded-lg transition cursor-pointer"
              >
                {joining ? 'Vinculando...' : 'Canjear código'}
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="w-full text-sm text-slate-400 hover:text-red-300 transition cursor-pointer pt-2"
          >
            Cerrar sesión{userEmail ? ` (${userEmail})` : ''}
          </button>
        </div>
      </main>
    );
  }

  const projectedStock = getProjectedStock(selectedMoveProduct, moveType, parsedMoveQty);
  const diffPreview = selectedMoveProduct ? parsedMoveQty - selectedMoveProduct.stock : 0;
  const activeWarehouseName = warehouses.find((w) => w.id === warehouseId)?.name || '';

  return (
    <main className="relative min-h-screen bg-[#0B1218] text-slate-100 p-6 md:p-10 overflow-x-hidden">
      <div
        aria-hidden="true"
        className="print:hidden pointer-events-none fixed inset-0 bg-cover bg-center opacity-20"
        style={{ backgroundImage: "url('/brand/dstock-bg.jpeg')" }}
      />
      <div
        aria-hidden="true"
        className="print:hidden pointer-events-none fixed inset-0 bg-gradient-to-b from-[#0B1218]/80 via-[#0B1218]/88 to-[#0B1218]/95"
      />

      <div className="relative z-10 max-w-6xl mx-auto space-y-6">
        <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="shrink-0">
            <div className="flex items-center gap-3">
              <img
                src="/brand/dstock-logo.png"
                alt="DStock"
                className="h-10 w-auto object-contain shrink-0"
              />
            </div>
            <div className="text-sm text-slate-400 flex flex-wrap lg:flex-nowrap items-center gap-x-2 gap-y-1.5 mt-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-200 whitespace-nowrap">
                <Building2 className="w-4 h-4 text-emerald-400 shrink-0" />
                {profile.org_name || 'Mi Empresa'}
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setOrgNameInput(profile.org_name || 'Mi Empresa');
                    setEditingOrg(true);
                  }}
                  className="text-slate-400 hover:text-emerald-400 p-1 rounded hover:bg-slate-900 transition cursor-pointer shrink-0"
                  title="Cambiar nombre de la empresa"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              <span className="text-slate-600">·</span>
              <div className="inline-flex items-center gap-1.5 shrink-0">
                <Warehouse className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                {isAdmin ? (
                  <>
                    <select
                      value={warehouseId}
                      onChange={(e) => loadWarehouseData(e.target.value)}
                      title="Seleccionar bodega activa"
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-0.5 text-xs font-medium text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
                    >
                      {warehouses.map((wh) => (
                        <option key={wh.id} value={wh.id}>
                          {wh.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setWarehouseNameInput(activeWarehouseName);
                        setEditingWarehouse(true);
                      }}
                      className="text-slate-400 hover:text-sky-400 p-1 rounded hover:bg-slate-900 transition cursor-pointer shrink-0"
                      title="Cambiar nombre de la bodega activa"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewWarehouseName('');
                        setShowNewWarehouseModal(true);
                      }}
                      className="text-xs px-2 py-0.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 transition cursor-pointer whitespace-nowrap"
                      title="Crear nueva bodega"
                    >
                      + Bodega
                    </button>
                  </>
                ) : (
                  <span className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-0.5 text-xs font-medium text-slate-200 whitespace-nowrap">
                    {activeWarehouseName || 'Bodega asignada'}
                  </span>
                )}
              </div>
              <span className="text-slate-600">·</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-900 border border-slate-800 text-emerald-300 whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5" />
                {roleLabel}
              </span>
              <span className="text-slate-600">·</span>
              <span className="whitespace-nowrap">
                {profile.full_name || userEmail || 'Usuario'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap lg:justify-end items-center gap-2">
            {isAdmin && (
              <>
                <div className="flex items-center gap-2 text-sm px-3.5 py-2 rounded-lg bg-slate-900/90 border border-emerald-500/30 text-emerald-300 whitespace-nowrap">
                  <DollarSign className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Valor total:</span>
                  <span className="font-bold">
                    ${Math.round(inventoryTotals.value).toLocaleString('es-CL')}
                  </span>
                  <span className="text-xs text-slate-400 pl-2 border-l border-slate-700">
                    {inventoryTotals.pallets}{' '}
                    {formatCatalogUnitLabel(inventoryTotals.pallets, 'pallet')} ·{' '}
                    {inventoryTotals.units}{' '}
                    {formatCatalogUnitLabel(inventoryTotals.units, 'un.')}
                  </span>
                </div>

                {(inventoryTotals.riskPallets > 0 || inventoryTotals.riskUnits > 0) && (
                  <div className="flex items-center gap-2 text-sm px-3.5 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 whitespace-nowrap">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                    <span>Por vencer:</span>
                    <span className="font-semibold">
                      {inventoryTotals.riskPallets}{' '}
                      {formatCatalogUnitLabel(inventoryTotals.riskPallets, 'pallet')} ·{' '}
                      {inventoryTotals.riskUnits}{' '}
                      {formatCatalogUnitLabel(inventoryTotals.riskUnits, 'un.')}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowTeamModal(true);
                    if (profile.organization_id) {
                      fetchTeamMembers(profile.organization_id);
                    }
                  }}
                  className="flex items-center gap-2 text-sm px-3.5 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 transition w-fit cursor-pointer whitespace-nowrap"
                >
                  <Users className="w-4 h-4 text-sky-400 shrink-0" />
                  Equipo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGeneratedCode('');
                    setCopiedCode(false);
                    setInviteWarehouseId(warehouseId || warehouses[0]?.id || '');
                    setShowInviteModal(true);
                  }}
                  className="flex items-center gap-2 text-sm px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 transition w-fit cursor-pointer whitespace-nowrap"
                >
                  <KeyRound className="w-4 h-4 shrink-0" />
                  Generar código
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setProfileFullName(profile.full_name || '');
                setProfilePhone(profile.phone || '');
                setProfileAddress(profile.address || '');
                setProfileBirthDate(profile.birth_date || '');
                setProfileEmailInput(isSyntheticRutEmail(userEmail) ? '' : userEmail);
                setProfileCurrentPassword('');
                setProfileNewPassword('');
                setProfileConfirmPassword('');
                setShowCurrentPassword(false);
                setShowNewPassword(false);
                setShowConfirmNewPassword(false);
                setShowProfileModal(true);
              }}
              className="flex items-center gap-2 text-sm px-3.5 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 transition w-fit cursor-pointer whitespace-nowrap"
            >
              <UserCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              Mi perfil
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-2 text-sm px-3.5 py-2 rounded-lg bg-slate-900/90 hover:bg-red-500/20 border border-slate-800 hover:border-red-500/40 text-slate-300 hover:text-red-300 transition w-fit cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              Cerrar sesión
            </button>
          </div>
        </header>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-sm p-3 rounded-lg">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm p-3 rounded-lg">
            {successMsg}
          </div>
        )}

        <section className="bg-slate-900/90 backdrop-blur-[2px] border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-400" />
              Registrar nuevo producto
            </h2>

            <button
              type="button"
              onClick={() => {
                setScannerMode('create');
                setShowScanner(true);
              }}
              className="flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 border border-emerald-500/30 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Escanear para agregar
            </button>
          </div>

          <form onSubmit={handleCreateProduct} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                ref={skuInputRef}
                type="text"
                required
                placeholder="SKU / Cód. barras (pistola o RF)"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const clean = sku.trim().toUpperCase();
                    setSku(clean);
                    const exists = products.find(
                      (p) => !p.is_deleted && p.sku.toUpperCase() === clean
                    );
                    if (exists) {
                      setSelectedQr(exists);
                      setMoveProductId(exists.id);
                      setMoveUnit(getProductUnit(exists));
                      setMoveExpirationDate(exists.expiration_date || '');
                      setMoveManufacturedDate(
                        isValidManufacturedDate(exists.manufactured_date)
                          ? exists.manufactured_date || ''
                          : ''
                      );
                      setError('');
                      setSuccessMsg(
                        `El código "${exists.sku}" ya existe (${exists.name}). Lo seleccioné para movimientos.`
                      );
                    } else {
                      nameInputRef.current?.focus();
                    }
                  }
                }}
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
              <input
                ref={nameInputRef}
                type="text"
                required
                placeholder="Nombre del producto"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500 ${
                  isAdmin ? 'sm:col-span-2 lg:col-span-2' : 'sm:col-span-2 lg:col-span-3'
                }`}
              />
              {isAdmin && (
                <>
                  <input
                    type="number"
                    min="0"
                    placeholder="Precio unidad ($)"
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder="Precio pallet ($)"
                    value={palletPrice}
                    onChange={(e) => setPalletPrice(e.target.value)}
                    className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </>
              )}
              <input
                type="number"
                min="1"
                placeholder="Un. por pallet"
                title="Unidades contenidas en cada pallet"
                value={unitsPerPallet}
                onChange={(e) => setUnitsPerPallet(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
              <input
                type="number"
                min="0"
                placeholder="Stock inicial"
                title="Cantidad inicial en bodega"
                value={initialStock}
                onChange={(e) => setInitialStock(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
              <div className="flex gap-2 sm:col-span-2 lg:col-span-2">
                <select
                  value={createUnit}
                  onChange={(e) => setCreateUnit(e.target.value as 'un.' | 'pallet')}
                  title="Unidad de medida del stock inicial"
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                >
                  <option value="un.">Unidades</option>
                  <option value="pallet">Pallets</option>
                </select>
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-semibold text-sm px-5 py-2 rounded-lg transition cursor-pointer shrink-0"
                >
                  {saving ? 'Guardando...' : 'Agregar'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Stock mínimo
                </label>
                <input
                  type="number"
                  min="0"
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Unidad stock mínimo
                </label>
                <select
                  value={minStockUnit}
                  onChange={(e) => setMinStockUnit(e.target.value as 'un.' | 'pallet')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-emerald-500"
                >
                  <option value="un.">Unidades</option>
                  <option value="pallet">Pallets</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Fecha de fabricación (opcional)
                </label>
                <input
                  type="date"
                  min="1900-01-01"
                  value={manufacturedDate}
                  onChange={(e) => setManufacturedDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Fecha de vencimiento (opcional)
                </label>
                <input
                  type="date"
                  min="1900-01-01"
                  value={expirationDate}
                  onChange={(e) => setExpirationDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </form>
        </section>

        <RfScannerPanel
          mode={rfQuickMode}
          onModeChange={setRfQuickMode}
          lastCode={rfLastCode}
          pendingDeleteProduct={pendingRfDeleteProduct}
          onCancelDelete={() => setPendingRfDeleteProduct(null)}
          onConfirmDelete={async (target) => {
            const fullProduct = products.find((p) => p.id === target.id);
            setPendingRfDeleteProduct(null);
            if (fullProduct && !fullProduct.is_deleted) {
              await handleToggleDeleteProduct(fullProduct, true);
            }
          }}
          onOpenCameraScanner={() => {
            setScannerMode('movement');
            setShowScanner(true);
          }}
        />

        <section className="bg-slate-900/90 backdrop-blur-[2px] border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold flex items-center gap-2">
              {moveType === 'ENTRADA' && (
                <ArrowDownCircle className="w-4 h-4 text-emerald-400" />
              )}
              {moveType === 'SALIDA' && (
                <ArrowUpCircle className="w-4 h-4 text-amber-400" />
              )}
              {moveType === 'AJUSTE' && (
                <RefreshCw className="w-4 h-4 text-sky-400" />
              )}
              Registrar movimiento de stock
            </h2>

            <button
              type="button"
              onClick={() => {
                setScannerMode('movement');
                setShowScanner(true);
              }}
              className="flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 border border-emerald-500/30 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Escanear QR / Barras
            </button>
          </div>

          <form
            onSubmit={handleRegisterMovement}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
          >
            <select
              required
              value={moveProductId}
              onChange={(e) => {
                const nextId = e.target.value;
                setMoveProductId(nextId);
                const found = products.find((p) => p.id === nextId);
                if (found) {
                  setMoveUnit(getProductUnit(found));
                  setMoveLooseUnits('0');
                  setMoveExpirationDate(found.expiration_date || '');
                  setMoveManufacturedDate(
                    isValidManufacturedDate(found.manufactured_date)
                      ? found.manufactured_date || ''
                      : ''
                  );
                }
              }}
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm sm:col-span-2 lg:col-span-3 focus:outline-none focus:border-emerald-500"
            >
              <option value="">Selecciona un producto...</option>
              {activeProducts.map((p) => {
                const val = getProductValuation(p);
                const unit = getProductUnit(p);
                return (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name} (
                    {formatSplitStockLabel(val.palletQty, val.unitQty, p.stock, unit)})
                  </option>
                );
              })}
            </select>

            <select
              value={moveType}
              onChange={(e) => {
                const nextType = e.target.value as 'ENTRADA' | 'SALIDA' | 'AJUSTE';
                setMoveType(nextType);
                setMoveReason(MOVEMENT_REASONS[nextType][0]);
                if (nextType !== 'AJUSTE') setMoveLooseUnits('0');
              }}
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            >
              <option value="ENTRADA">ENTRADA (+)</option>
              <option value="SALIDA">SALIDA (-)</option>
              <option value="AJUSTE">AJUSTE (=)</option>
            </select>

            <select
              value={moveReason}
              onChange={(e) => setMoveReason(e.target.value)}
              title="Motivo o razón del movimiento"
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm sm:col-span-2 lg:col-span-2 focus:outline-none focus:border-emerald-500"
            >
              {MOVEMENT_REASONS[moveType].map((reason) => (
                <option key={reason} value={reason}>
                  {reason}
                </option>
              ))}
            </select>

            <input
              type="number"
              min={moveType === 'AJUSTE' ? '0' : '1'}
              required
              placeholder={
                moveType === 'AJUSTE'
                  ? 'Nueva cant.'
                  : moveType === 'ENTRADA'
                  ? 'Cant. a sumar'
                  : 'Cant. a restar'
              }
              value={moveQty}
              onChange={(e) => setMoveQty(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            />

            <select
              value={moveUnit}
              onChange={(e) => {
                const nextUnit = e.target.value as 'un.' | 'pallet';
                setMoveUnit(nextUnit);
                if (nextUnit !== 'pallet') setMoveLooseUnits('0');
              }}
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            >
              <option value="un.">Unidades</option>
              <option value="pallet">Pallets</option>
            </select>

            {moveType === 'AJUSTE' && moveUnit === 'pallet' && (
              <input
                type="number"
                min="0"
                placeholder="Un. sueltas"
                title="Unidades sueltas adicionales en el mismo lote"
                value={moveLooseUnits}
                onChange={(e) => setMoveLooseUnits(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
            )}

            <input
              type="date"
              min="1900-01-01"
              title="Fecha de vencimiento del lote (opcional)"
              value={moveExpirationDate}
              onChange={(e) => setMoveExpirationDate(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
            />

            <input
              type="text"
              required
              placeholder={`Detalle obligatorio para ${moveReason} (ej: Boleta #102)`}
              value={moveNote}
              onChange={(e) => setMoveNote(e.target.value)}
              className={`bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500 ${
                moveType === 'AJUSTE' && moveUnit === 'pallet'
                  ? 'sm:col-span-2 lg:col-span-1'
                  : 'sm:col-span-2 lg:col-span-2'
              }`}
            />

            <button
              type="submit"
              disabled={moving || !moveProductId}
              className="bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg transition cursor-pointer"
            >
              {moving ? 'Aplicando...' : 'Aplicar'}
            </button>
          </form>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            {selectedMoveProduct ? (
              <p className="text-xs text-slate-400">
                {moveType === 'AJUSTE' ? (
                  <>
                    Ajuste en lote:{' '}
                    <span className="text-sky-400 font-semibold">
                      {parsedMoveQty} {formatCatalogUnitLabel(parsedMoveQty, moveUnit)}
                      {parsedLooseUnits > 0
                        ? ` + ${parsedLooseUnits} ${formatCatalogUnitLabel(parsedLooseUnits, 'un.')}`
                        : ''}
                    </span>{' '}
                    <span className="text-slate-300">
                      (base total {selectedMoveProduct.stock}, ref. diff{' '}
                      {diffPreview >= 0 ? `+${diffPreview}` : diffPreview})
                    </span>
                  </>
                ) : moveType === 'ENTRADA' ? (
                  <>
                    Nuevo stock:{' '}
                    <span className="text-emerald-400 font-semibold">
                      {projectedStock}
                    </span>{' '}
                    → Quedará en:{' '}
                    <span className="text-slate-200 font-semibold">
                      {projectedStock}
                    </span>{' '}
                    <span className="text-slate-300">
                      (base {selectedMoveProduct.stock} +{parsedMoveQty}{' '}
                      {formatCatalogUnitLabel(parsedMoveQty, moveUnit)})
                    </span>
                  </>
                ) : (
                  <>
                    Salida FEFO:{' '}
                    <span className="text-amber-300 font-semibold">
                      -{parsedMoveQty} {formatCatalogUnitLabel(parsedMoveQty, moveUnit)}
                    </span>{' '}
                    <span className="text-slate-300">
                      (descuenta primero lotes próximos a vencer)
                    </span>
                  </>
                )}
                <span className="text-slate-300 ml-2">· {moveReason}</span>
                {moveExpirationDate ? (
                  <span className={`ml-2 ${getExpirationInfo(moveExpirationDate).className}`}>
                    · Venc. lote: {formatDateDMY(moveExpirationDate)}
                    {getExpirationInfo(moveExpirationDate).badge}
                  </span>
                ) : (
                  <span className="ml-2 text-slate-500">· Sin vencimiento</span>
                )}
              </p>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Fecha fabricación (opcional):</span>
              <input
                type="date"
                min="1900-01-01"
                value={moveManufacturedDate}
                onChange={(e) => setMoveManufacturedDate(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>
        </section>

        {selectedQr && (
          <section
            id="print-label-area"
            className="bg-slate-900/95 border border-emerald-500/40 rounded-xl p-6 flex flex-col md:flex-row items-center justify-between gap-6"
          >
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="flex flex-wrap items-center justify-center gap-4">
                <div className="bg-white p-3 rounded-lg">
                  <QRCodeSVG value={selectedQr.sku} size={110} />
                </div>
                <div className="bg-white px-3 py-2 rounded-lg flex items-center justify-center">
                  <Barcode
                    value={selectedQr.sku}
                    height={60}
                    width={1.6}
                    fontSize={13}
                    margin={4}
                  />
                </div>
              </div>
              <div className="space-y-1 text-center md:text-left">
                <h2 className="text-lg font-bold">{selectedQr.name}</h2>
                <p className="text-sm text-slate-400">SKU / Código: {selectedQr.sku}</p>
                {(() => {
                  const currentProd =
                    products.find((p) => p.id === selectedQr.id) || selectedQr;
                  const unit = getProductUnit(currentProd);
                  const minUnit = getProductMinUnit(currentProd);
                  const valuation = getProductValuation(currentProd);
                  return (
                    <>
                      {isAdmin && (
                        <p className="text-sm text-emerald-400 font-semibold">
                          Unidad: ${Number(currentProd.sale_price).toLocaleString('es-CL')} ·
                          Pallet: $
                          {Math.round(valuation.effectivePalletPrice).toLocaleString('es-CL')}{' '}
                          ({currentProd.units_per_pallet} un./pallet)
                        </p>
                      )}
                      <p className="text-xs text-slate-400 pt-1 print:hidden">
                        Stock actual:{' '}
                        {formatSplitStockLabel(
                          valuation.palletQty,
                          valuation.unitQty,
                          currentProd.stock,
                          unit
                        )}
                        {valuation.palletQty > 0 && currentProd.units_per_pallet > 1
                          ? ` (eq. ${valuation.equivalentUnits.toLocaleString('es-CL')} un.)`
                          : ''}{' '}
                        | Stock mínimo: {currentProd.min_stock}{' '}
                        {formatCatalogUnitLabel(currentProd.min_stock, minUnit)}
                        {isAdmin && (
                          <>
                            {' '}
                            | Valor: $
                            {Math.round(valuation.totalValue).toLocaleString('es-CL')}
                          </>
                        )}
                      </p>
                    </>
                  );
                })()}
                {(isValidManufacturedDate(selectedQr.manufactured_date) ||
                  selectedQr.expiration_date) && (
                  <p className="text-xs text-slate-400">
                    {isValidManufacturedDate(selectedQr.manufactured_date) &&
                      `Fab.: ${formatDateDMY(selectedQr.manufactured_date)}`}
                    {isValidManufacturedDate(selectedQr.manufactured_date) &&
                      selectedQr.expiration_date &&
                      ' · '}
                    {selectedQr.expiration_date && (
                      <span
                        className={
                          getExpirationInfo(selectedQr.expiration_date).className
                        }
                      >
                        Venc.: {formatDateDMY(selectedQr.expiration_date)}
                        {getExpirationInfo(selectedQr.expiration_date).badge}
                      </span>
                    )}
                  </p>
                )}
              </div>
            </div>

            <div className="print:hidden flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedBatchProduct(selectedQr)}
                className="flex items-center gap-2 text-sm font-semibold px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 transition cursor-pointer"
              >
                <Layers className="w-4 h-4 text-sky-400" />
                Ver lotes
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-2 text-sm font-semibold px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-950 transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Imprimir etiqueta
              </button>
            </div>
          </section>
        )}

        <section className="bg-slate-900/90 backdrop-blur-[2px] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-400" />
              Catálogo de productos ({filteredProducts.length})
            </h2>

            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-emerald-500"
              >
                <option value="ALL">Todos los estados</option>
                <option value="DISPONIBLE">DISPONIBLE</option>
                <option value="STOCK BAJO">STOCK BAJO</option>
                <option value="SIN STOCK">SIN STOCK</option>
                <option value="VENDIDO">VENDIDO</option>
                <option value="ELIMINADO">ELIMINADO</option>
              </select>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por SKU o nombre..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-8 py-1.5 text-sm focus:outline-none focus:border-emerald-500"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="text-slate-400 hover:text-white absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                    title="Limpiar búsqueda"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleExportCatalogCsv}
                disabled={filteredProducts.length === 0}
                title="Descargar catálogo filtrado en CSV (Excel)"
                className="flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 border border-slate-700 transition cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Exportar CSV
              </button>
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <p className="p-6 text-sm text-slate-400 text-center">
              {products.length === 0
                ? 'Aún no tienes productos registrados en esta bodega. Agrega el primero arriba.'
                : 'No hay productos que coincidan con tu búsqueda.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-950/60 text-slate-400 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3">Producto</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Pallet / Unidad</th>
                    <th className="px-4 py-3">Fechas y lotes</th>
                    {isAdmin && <th className="px-4 py-3">Precio / Valor</th>}
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {filteredProducts.map((p) => {
                    const status = getProductStatus(p);
                    const batch = getBatchSummaryByProduct(p);
                    const baseExpStyle = getExpirationInfo(p.expiration_date);
                    const prodUnit = getProductUnit(p);
                    const prodMinUnit = getProductMinUnit(p);
                    const minUnitLabel = formatCatalogUnitLabel(p.min_stock, prodMinUnit);
                    const valuation = getProductValuation(p);

                    return (
                      <tr
                        key={p.id}
                        className={`hover:bg-slate-800/40 ${
                          p.is_deleted ? 'opacity-60' : ''
                        }`}
                      >
                        <td className="px-4 py-3 font-mono text-emerald-400">
                          {p.sku}
                        </td>
                        <td
                          className={`px-4 py-3 font-medium ${
                            p.is_deleted ? 'line-through text-slate-400' : ''
                          }`}
                        >
                          {p.name}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${status.className}`}
                          >
                            {status.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-semibold">
                            {formatSplitStockLabel(
                              valuation.palletQty,
                              valuation.unitQty,
                              p.stock,
                              prodUnit
                            )}
                          </span>
                          {valuation.palletQty > 0 && p.units_per_pallet > 1 && (
                            <div className="text-[11px] text-sky-400/90">
                              Eq. {valuation.equivalentUnits.toLocaleString('es-CL')} un.
                            </div>
                          )}
                          <div className="text-slate-500 text-xs">
                            mín. {p.min_stock} {minUnitLabel}
                          </div>
                        </td>
                        <td
                          className="px-4 py-3 text-xs text-slate-400 cursor-pointer hover:text-slate-200"
                          onClick={() => setSelectedBatchProduct(p)}
                          title="Ver detalle de lotes"
                        >
                          <div className="space-y-0.5">
                            {isValidManufacturedDate(p.manufactured_date) && (
                              <div>Fab: {formatDateDMY(p.manufactured_date)}</div>
                            )}
                            <div
                              className={`${baseExpStyle.className} whitespace-nowrap`}
                            >
                              {p.expiration_date
                                ? `Venc: ${formatDateDMY(p.expiration_date)}${baseExpStyle.badge}`
                                : 'Sin vencimiento'}
                            </div>
                            {batch.items.length > 0 && (
                              <div className="text-[11px] flex flex-wrap gap-x-2 gap-y-0.5">
                                {batch.items.map((item) => {
                                  const hasExp = item.dateKey !== 'sin-vencimiento';
                                  const itemStyle = hasExp
                                    ? getExpirationInfo(item.dateKey)
                                    : { className: 'text-slate-500', badge: '', isUrgent: false };
                                  return (
                                    <span
                                      key={`${item.dateKey}-${item.rawUnit}`}
                                      className={
                                        itemStyle.isUrgent
                                          ? 'text-red-400 font-semibold'
                                          : 'text-slate-400'
                                      }
                                    >
                                      {item.qty} {item.unit} (
                                      {hasExp
                                        ? `${formatDateDMY(item.dateKey)}${itemStyle.badge}`
                                        : 'sin venc.'}
                                      )
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                            {batch.untrackedQty > 0 && (
                              <div className="text-[11px] text-slate-500">
                                Sin lote en historial: {batch.untrackedQty} un.
                              </div>
                            )}
                          </div>
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-semibold text-emerald-400">
                              ${Math.round(valuation.totalValue).toLocaleString('es-CL')}
                            </div>
                            <div className="text-xs text-slate-400">
                              un. ${Number(p.sale_price).toLocaleString('es-CL')} · pallet $
                              {Math.round(valuation.effectivePalletPrice).toLocaleString('es-CL')}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {p.units_per_pallet} un./pallet
                            </div>
                          </td>
                        )}
                        <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                          <button
                            onClick={() => setSelectedQr(p)}
                            className="text-xs px-2.5 py-1 rounded bg-sky-500/10 text-sky-400 hover:bg-sky-500/20 cursor-pointer"
                          >
                            Ver códigos
                          </button>
                          {isAdmin && !p.is_deleted && (
                            <button
                              onClick={() => openEditModal(p)}
                              className="text-xs p-1.5 rounded text-slate-300 hover:text-amber-400 hover:bg-amber-500/10 inline-flex align-middle cursor-pointer"
                              title="Editar producto"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              onClick={() => handleToggleDeleteProduct(p)}
                              className={`text-xs p-1.5 rounded inline-flex align-middle cursor-pointer ${
                                p.is_deleted
                                  ? 'text-emerald-400 hover:bg-emerald-500/10'
                                  : 'text-slate-400 hover:text-red-400 hover:bg-red-500/10'
                              }`}
                              title={
                                p.is_deleted
                                  ? 'Restaurar producto'
                                  : 'Marcar como eliminado'
                              }
                            >
                              {p.is_deleted ? (
                                <RotateCcw className="w-4 h-4" />
                              ) : (
                                <Trash2 className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-slate-900/90 backdrop-blur-[2px] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <History className="w-4 h-4 text-sky-400" />
              Últimos movimientos ({filteredMovements.length})
            </h2>

            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
              <select
                value={movementReasonFilter}
                onChange={(e) => setMovementReasonFilter(e.target.value)}
                title="Filtrar movimientos por motivo"
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-emerald-500 w-full sm:w-auto"
              >
                <option value="ALL">Todos los motivos</option>
                {ALL_MOVEMENT_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleExportMovementsCsv}
                disabled={filteredMovements.length === 0}
                title="Descargar movimientos filtrados en CSV (Excel)"
                className="flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 border border-slate-700 transition cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-sky-400" />
                Exportar CSV
              </button>
            </div>
          </div>

          {filteredMovements.length === 0 ? (
            <p className="p-6 text-sm text-slate-400 text-center">
              {movements.length === 0
                ? 'Aún no hay movimientos registrados en esta bodega.'
                : 'No hay movimientos que coincidan con el motivo seleccionado.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-950/60 text-slate-400 text-xs uppercase">
                  <tr>
                    <th className="px-5 py-3">Fecha</th>
                    <th className="px-5 py-3">Usuario</th>
                    <th className="px-5 py-3">Producto</th>
                    <th className="px-5 py-3">Tipo</th>
                    <th className="px-5 py-3">Cantidad</th>
                    <th className="px-5 py-3">Nota</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {filteredMovements.map((m) => {
                    const prod = products.find((p) => p.id === m.product_id);
                    const badgeClass =
                      m.type === 'ENTRADA'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : m.type === 'SALIDA'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-sky-500/15 text-sky-400';

                    const movExpDate = extractExpirationFromNote(m.note);
                    const movExpStyle = getExpirationInfo(movExpDate);
                    const movUnit = formatCatalogUnitLabel(
                      m.quantity,
                      extractUnitFromNote(m.note)
                    );
                    const movSign = getMovementSign(m.type, m.note);

                    return (
                      <tr key={m.id} className="hover:bg-slate-800/40">
                        <td className="px-5 py-3 text-slate-400 whitespace-nowrap">
                          {new Date(m.created_at).toLocaleString('es-CL', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="px-5 py-3 text-slate-300 whitespace-nowrap">
                          {m.actor_name || 'Usuario del sistema'}
                        </td>
                        <td className="px-5 py-3 font-medium">
                          {prod ? (
                            <>
                              <span className="font-mono text-emerald-400 mr-2">
                                {prod.sku}
                              </span>
                              <span
                                className={
                                  prod.is_deleted
                                    ? 'line-through text-slate-500'
                                    : ''
                                }
                              >
                                {prod.name}
                              </span>
                            </>
                          ) : (
                            <span className="text-slate-500">Producto eliminado</span>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${badgeClass}`}
                          >
                            {m.type}
                          </span>
                        </td>
                        <td className="px-5 py-3 font-semibold whitespace-nowrap">
                          {movSign}
                          {m.quantity}{' '}
                          <span className="text-xs font-normal text-slate-400">
                            {movUnit}
                          </span>
                        </td>
                        <td
                          className={`px-5 py-3 ${
                            movExpStyle.isUrgent
                              ? 'text-red-400 font-semibold'
                              : 'text-slate-400'
                          }`}
                        >
                          {cleanNoteText(m.note, m.type, m.quantity)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {showProfileModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
                <UserCircle2 className="w-5 h-5 text-emerald-400" />
                Mi perfil
              </h3>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Nombre completo</label>
                <input
                  type="text"
                  required
                  value={profileFullName}
                  onChange={(e) => setProfileFullName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              {profile.rut && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">RUT (solo lectura)</label>
                  <input
                    type="text"
                    readOnly
                    value={profile.rut}
                    className="w-full bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-400 cursor-not-allowed"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs text-slate-400 mb-1">Correo electrónico</label>
                <input
                  type="email"
                  value={profileEmailInput}
                  onChange={(e) => setProfileEmailInput(e.target.value)}
                  placeholder="tu-correo@empresa.cl"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Teléfono</label>
                  <input
                    type="tel"
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    placeholder="+56 9 1234 5678"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Fecha de nacimiento</label>
                  <input
                    type="date"
                    value={profileBirthDate}
                    onChange={(e) => setProfileBirthDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Dirección</label>
                <input
                  type="text"
                  value={profileAddress}
                  onChange={(e) => setProfileAddress(e.target.value)}
                  placeholder="Calle, número, comuna"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-3">
                <p className="text-xs font-semibold text-slate-300">
                  Cambiar contraseña (opcional)
                </p>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Contraseña actual</label>
                  <div className="relative">
                    <input
                      type={showCurrentPassword ? 'text' : 'password'}
                      value={profileCurrentPassword}
                      onChange={(e) => setProfileCurrentPassword(e.target.value)}
                      placeholder="Tu contraseña actual"
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 pr-10 text-sm focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword((prev) => !prev)}
                      className="text-slate-400 hover:text-slate-200 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                      title={showCurrentPassword ? 'Ocultar' : 'Mostrar'}
                    >
                      {showCurrentPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Contraseña nueva</label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      value={profileNewPassword}
                      onChange={(e) => setProfileNewPassword(e.target.value)}
                      placeholder="Mínimo 8 caracteres"
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 pr-10 text-sm focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      className="text-slate-400 hover:text-slate-200 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                      title={showNewPassword ? 'Ocultar' : 'Mostrar'}
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Confirmar contraseña
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmNewPassword ? 'text' : 'password'}
                      value={profileConfirmPassword}
                      onChange={(e) => setProfileConfirmPassword(e.target.value)}
                      placeholder="Repite la nueva contraseña"
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 pr-10 text-sm focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmNewPassword((prev) => !prev)}
                      className="text-slate-400 hover:text-slate-200 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                      title={showConfirmNewPassword ? 'Ocultar' : 'Mostrar'}
                    >
                      {showConfirmNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <PasswordChecklist
                  items={getPasswordChecks(profileNewPassword, profileConfirmPassword)}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 cursor-pointer"
                >
                  {savingProfile ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showTeamModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
                <Users className="w-5 h-5 text-sky-400" />
                Equipo de {profile.org_name || 'tu empresa'}
              </h3>
              <button
                type="button"
                onClick={() => setShowTeamModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingTeam ? (
              <p className="text-sm text-slate-400 py-4 text-center">Cargando equipo...</p>
            ) : teamMembers.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center">
                No hay usuarios registrados en tu empresa.
              </p>
            ) : (
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden max-h-96 overflow-y-auto">
                {teamMembers.map((member) => {
                  const whName =
                    warehouses.find((w) => w.id === member.warehouse_id)?.name ||
                    'Sin bodega asignada';
                  const isSelf = member.id === userId;
                  const normalizedRole =
                    String(member.role || '').toLowerCase().trim() === 'admin' ||
                    String(member.role || '').toLowerCase().trim() === 'owner' ||
                    String(member.role || '').toLowerCase().trim() === 'administrador'
                      ? 'admin'
                      : 'operator';
                  const isBusy =
                    updatingMemberId === member.id || removingMemberId === member.id;

                  return (
                    <div
                      key={member.id}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 bg-slate-950/60"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-100 truncate">
                          {member.full_name || 'Usuario sin nombre'}
                          {isSelf && (
                            <span className="ml-2 text-[11px] font-normal text-emerald-400">
                              (Tú)
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-400">
                          {formatRoleLabel(member.role)} · {whName}
                        </p>
                      </div>

                      {!isSelf && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            disabled={isBusy}
                            value={member.warehouse_id || ''}
                            onChange={(e) =>
                              handleUpdateTeamMemberAssignment(
                                member,
                                e.target.value,
                                normalizedRole
                              )
                            }
                            title="Asignar bodega"
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-emerald-500 disabled:opacity-50 cursor-pointer"
                          >
                            <option value="">Sin bodega asignada</option>
                            {warehouses.map((wh) => (
                              <option key={wh.id} value={wh.id}>
                                {wh.name}
                              </option>
                            ))}
                          </select>

                          <select
                            disabled={isBusy}
                            value={normalizedRole}
                            onChange={(e) =>
                              handleUpdateTeamMemberAssignment(
                                member,
                                member.warehouse_id || '',
                                e.target.value
                              )
                            }
                            title="Cambiar rol"
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-emerald-500 disabled:opacity-50 cursor-pointer"
                          >
                            <option value="operator">Operario</option>
                            <option value="admin">Administrador (a)</option>
                          </select>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRemoveTeamMember(member)}
                            className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 disabled:opacity-50 transition cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {removingMemberId === member.id ? 'Eliminando...' : 'Eliminar'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {showNewWarehouseModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100">
                Nueva bodega
              </h3>
              <button
                type="button"
                onClick={() => setShowNewWarehouseModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateWarehouse} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Nombre de la bodega
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Bodega Norte"
                  value={newWarehouseName}
                  onChange={(e) => setNewWarehouseName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewWarehouseModal(false)}
                  className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingWarehouse}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 cursor-pointer"
                >
                  {creatingWarehouse ? 'Creando...' : 'Crear bodega'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingWarehouse && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100">
                Cambiar nombre de la bodega
              </h3>
              <button
                type="button"
                onClick={() => setEditingWarehouse(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateWarehouseName} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Nombre de la bodega
                </label>
                <input
                  type="text"
                  required
                  value={warehouseNameInput}
                  onChange={(e) => setWarehouseNameInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingWarehouse(false)}
                  className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingWarehouse}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 cursor-pointer"
                >
                  {savingWarehouse ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedBatchProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
                  <Layers className="w-5 h-5 text-sky-400" />
                  Lotes de {selectedBatchProduct.sku}
                </h3>
                <p className="text-xs text-slate-400">
                  {selectedBatchProduct.name}
                  {selectedBatchProduct.units_per_pallet > 1
                    ? ` · ${selectedBatchProduct.units_per_pallet} un./pallet`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBatchProduct(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              const skuKey = String(selectedBatchProduct.sku || '').toUpperCase();
              const sameSkuIds = new Set(
                products
                  .filter((p) => !p.is_deleted && String(p.sku || '').toUpperCase() === skuKey)
                  .map((p) => p.id)
              );
              const prodBatches = batches.filter(
                (b) => sameSkuIds.has(b.product_id) && b.quantity > 0
              );

              if (prodBatches.length === 0) {
                return (
                  <p className="text-sm text-slate-400 py-4 text-center">
                    Este SKU aún no tiene lotes registrados en <code>inventory_batches</code>.
                  </p>
                );
              }

              const modalVal = getProductValuation(selectedBatchProduct);

              return (
                <>
                  <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden">
                    {prodBatches.map((b) => {
                      const hasExp = Boolean(b.expiration_date);
                      const exp = getExpirationInfo(b.expiration_date);
                      const unitLabel = b.unit_type === 'pallet' ? 'pallet' : 'un.';
                      const equiv =
                        b.unit_type === 'pallet' && selectedBatchProduct.units_per_pallet > 1
                          ? b.quantity * selectedBatchProduct.units_per_pallet
                          : null;
                      return (
                        <div
                          key={b.id}
                          className="flex items-center justify-between px-4 py-3 bg-slate-950/60"
                        >
                          <div>
                            <p className="text-sm font-semibold text-slate-100">
                              {b.quantity} {formatCatalogUnitLabel(b.quantity, unitLabel)}
                              {equiv !== null && (
                                <span className="text-xs font-normal text-sky-400 ml-2">
                                  ({equiv.toLocaleString('es-CL')} un.)
                                </span>
                              )}
                            </p>
                            <p
                              className={`text-xs ${
                                hasExp ? exp.className : 'text-slate-500'
                              }`}
                            >
                              {hasExp
                                ? `Venc: ${formatDateDMY(b.expiration_date)}${exp.badge}`
                                : 'Sin vencimiento'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setMoveProductId(selectedBatchProduct.id);
                              setMoveType('AJUSTE');
                              setMoveReason(MOVEMENT_REASONS.AJUSTE[0]);
                              setMoveUnit(unitLabel);
                              setMoveQty(String(b.quantity));
                              setMoveLooseUnits('0');
                              setMoveExpirationDate(b.expiration_date || '');
                              setMoveManufacturedDate(b.manufactured_date || '');
                              setSelectedBatchProduct(null);
                            }}
                            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 border border-sky-500/30 cursor-pointer"
                          >
                            Ajustar lote
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs text-slate-400 text-right">
                    Total equivalente:{' '}
                    <span className="text-sky-400 font-semibold">
                      {modalVal.equivalentUnits.toLocaleString('es-CL')} un.
                    </span>
                  </p>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {showInviteModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100">
                Generar código de equipo
              </h3>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Rol del trabajador
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'operator' | 'admin')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                >
                  <option value="operator">Operario</option>
                  <option value="admin">Administrador (a)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Bodega asignada
                </label>
                <select
                  value={inviteWarehouseId}
                  onChange={(e) => setInviteWarehouseId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                >
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleGenerateInviteCode}
                disabled={generatingCode}
                className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-semibold text-sm px-4 py-2.5 rounded-lg transition cursor-pointer"
              >
                {generatingCode ? 'Generando...' : 'Crear código (24h · 1 uso)'}
              </button>

              {generatedCode && (
                <div className="bg-slate-950 border border-emerald-500/40 rounded-xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-400">Comparte este código:</p>
                    <p className="font-mono text-2xl font-bold tracking-widest text-emerald-400">
                      {generatedCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 cursor-pointer"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        Copiar
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {editingOrg && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100">
                Cambiar nombre de la empresa
              </h3>
              <button
                type="button"
                onClick={() => setEditingOrg(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateOrganizationName} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Nombre comercial
                </label>
                <input
                  type="text"
                  required
                  value={orgNameInput}
                  onChange={(e) => setOrgNameInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingOrg(false)}
                  className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingOrg}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 cursor-pointer"
                >
                  {savingOrg ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingProduct && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100">
                Editar producto
              </h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateProduct} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  SKU / Código de barras
                </label>
                <input
                  type="text"
                  required
                  value={editSku}
                  onChange={(e) => setEditSku(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Nombre del producto
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Precio unidad ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Precio pallet ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editPalletPrice}
                    onChange={(e) => setEditPalletPrice(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Un. por pallet
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={editUnitsPerPallet}
                    onChange={(e) => setEditUnitsPerPallet(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Stock mínimo
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editMinStock}
                    onChange={(e) => setEditMinStock(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Unidad mín.
                  </label>
                  <select
                    value={editMinStockUnit}
                    onChange={(e) =>
                      setEditMinStockUnit(e.target.value as 'un.' | 'pallet')
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                  >
                    <option value="un.">Unidades</option>
                    <option value="pallet">Pallets</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Fecha fabricación (opcional)
                  </label>
                  <input
                    type="date"
                    min="1900-01-01"
                    value={editManufacturedDate}
                    onChange={(e) => setEditManufacturedDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Fecha vencimiento (opcional)
                  </label>
                  <input
                    type="date"
                    min="1900-01-01"
                    value={editExpirationDate}
                    onChange={(e) => setEditExpirationDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 cursor-pointer"
                >
                  {updating ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showScanner && (
        <QrScanner
          onScanSuccess={handleQrScanned}
          onClose={() => setShowScanner(false)}
        />
      )}
    </main>
  );
}