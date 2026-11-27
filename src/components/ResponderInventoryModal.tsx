import React, { useState, useEffect } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError } from '../lib/firebase';
import { useAuth } from '../lib/authContext';
import { Responder, ResponderInventory } from '../types';
import { Package, Plus, Trash2, CheckCircle2, RefreshCw, X, Pill, Utensils, Home, LifeBuoy, Shield } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  responderProfile?: Responder;
}

export default function ResponderInventoryModal({ isOpen, onClose, responderProfile }: Props) {
  const { user } = useAuth();
  const [inventory, setInventory] = useState<ResponderInventory>({
    foodRations: 0,
    waterLiters: 0,
    medicalKits: 0,
    shelterKits: 0,
    boats: 0,
    customItems: {}
  });

  const [newCustomKey, setNewCustomKey] = useState('');
  const [newCustomVal, setNewCustomVal] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    if (responderProfile?.inventory) {
      setInventory({
        foodRations: responderProfile.inventory.foodRations || 0,
        waterLiters: responderProfile.inventory.waterLiters || 0,
        medicalKits: responderProfile.inventory.medicalKits || 0,
        shelterKits: responderProfile.inventory.shelterKits || 0,
        boats: responderProfile.inventory.boats || 0,
        customItems: responderProfile.inventory.customItems || {}
      });
    }
  }, [responderProfile]);

  if (!isOpen) return null;

  const handleSaveInventory = async () => {
    if (!user) return;
    setSaving(true);
    setSaveSuccess(false);
    try {
      const respRef = doc(db, 'responders', user.uid);
      await updateDoc(respRef, {
        inventory
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      console.error('Error updating inventory:', err);
      handleFirestoreError(err, 'responders', 'update');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCustom = () => {
    if (!newCustomKey.trim()) return;
    setInventory(prev => ({
      ...prev,
      customItems: {
        ...(prev.customItems || {}),
        [newCustomKey.trim()]: Number(newCustomVal) || 0
      }
    }));
    setNewCustomKey('');
    setNewCustomVal(0);
  };

  const handleRemoveCustom = (key: string) => {
    setInventory(prev => {
      const updated = { ...(prev.customItems || {}) };
      delete updated[key];
      return { ...prev, customItems: updated };
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fadeIn">
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full text-slate-900 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 bg-slate-900 text-white flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-extrabold text-sm uppercase tracking-wider">NGO & Responder Stock Inventory</h2>
              <p className="text-[10px] text-slate-400">Declare live supply capacities for automated matching</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 text-xs overflow-y-auto max-h-[70vh]">
          {saveSuccess && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-2.5 rounded-md font-semibold flex items-center gap-2 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Stock inventory updated and saved to Firestore!</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            {/* Food Rations */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <label className="font-bold text-slate-700 flex items-center gap-1.5">
                <Utensils className="w-3.5 h-3.5 text-orange-600" />
                <span>Food Rations (Kits)</span>
              </label>
              <input
                type="number"
                min="0"
                value={inventory.foodRations || 0}
                onChange={e => setInventory({ ...inventory, foodRations: parseInt(e.target.value) || 0 })}
                className="w-full text-sm font-bold p-2 border border-slate-300 rounded bg-white focus:outline-none focus:border-slate-800"
              />
            </div>

            {/* Water Liters */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <label className="font-bold text-slate-700 flex items-center gap-1.5">
                <LifeBuoy className="w-3.5 h-3.5 text-cyan-600" />
                <span>Clean Water (Liters)</span>
              </label>
              <input
                type="number"
                min="0"
                value={inventory.waterLiters || 0}
                onChange={e => setInventory({ ...inventory, waterLiters: parseInt(e.target.value) || 0 })}
                className="w-full text-sm font-bold p-2 border border-slate-300 rounded bg-white focus:outline-none focus:border-slate-800"
              />
            </div>

            {/* Medical Kits */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <label className="font-bold text-slate-700 flex items-center gap-1.5">
                <Pill className="w-3.5 h-3.5 text-red-600" />
                <span>Medical Kits</span>
              </label>
              <input
                type="number"
                min="0"
                value={inventory.medicalKits || 0}
                onChange={e => setInventory({ ...inventory, medicalKits: parseInt(e.target.value) || 0 })}
                className="w-full text-sm font-bold p-2 border border-slate-300 rounded bg-white focus:outline-none focus:border-slate-800"
              />
            </div>

            {/* Shelter Kits */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <label className="font-bold text-slate-700 flex items-center gap-1.5">
                <Home className="w-3.5 h-3.5 text-blue-600" />
                <span>Shelter Kits</span>
              </label>
              <input
                type="number"
                min="0"
                value={inventory.shelterKits || 0}
                onChange={e => setInventory({ ...inventory, shelterKits: parseInt(e.target.value) || 0 })}
                className="w-full text-sm font-bold p-2 border border-slate-300 rounded bg-white focus:outline-none focus:border-slate-800"
              />
            </div>

            {/* Rescue Boats */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1 col-span-2">
              <label className="font-bold text-slate-700 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-amber-600" />
                <span>Rescue Boats / Vehicles</span>
              </label>
              <input
                type="number"
                min="0"
                value={inventory.boats || 0}
                onChange={e => setInventory({ ...inventory, boats: parseInt(e.target.value) || 0 })}
                className="w-full text-sm font-bold p-2 border border-slate-300 rounded bg-white focus:outline-none focus:border-slate-800"
              />
            </div>
          </div>

          {/* Custom Resource Items */}
          <div className="border-t pt-3 space-y-2">
            <span className="font-extrabold text-slate-700 uppercase tracking-wider block text-[10px]">
              Custom NGO Specialized Supplies
            </span>

            {inventory.customItems && Object.keys(inventory.customItems).length > 0 && (
              <div className="space-y-1.5">
                {Object.entries(inventory.customItems).map(([key, val]) => (
                  <div key={key} className="flex items-center justify-between bg-slate-100 p-2 rounded text-xs font-semibold">
                    <span>{key}</span>
                    <div className="flex items-center gap-2">
                      <span className="bg-slate-900 text-white font-mono px-2 py-0.5 rounded text-[11px]">{val}</span>
                      <button
                        onClick={() => handleRemoveCustom(key)}
                        className="text-red-500 hover:text-red-700 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Item (e.g. Oxygen Cylinders)"
                value={newCustomKey}
                onChange={e => setNewCustomKey(e.target.value)}
                className="flex-grow p-2 border border-slate-300 rounded text-xs"
              />
              <input
                type="number"
                min="0"
                placeholder="Qty"
                value={newCustomVal}
                onChange={e => setNewCustomVal(parseInt(e.target.value) || 0)}
                className="w-20 p-2 border border-slate-300 rounded text-xs font-bold"
              />
              <button
                onClick={handleAddCustom}
                className="bg-slate-800 text-white px-3 py-2 rounded font-bold hover:bg-slate-900 transition flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2 shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 text-slate-700 font-bold rounded hover:bg-slate-100 text-xs transition"
          >
            Cancel
          </button>
          <button
            onClick={handleSaveInventory}
            disabled={saving}
            className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-extrabold rounded text-xs transition flex items-center gap-1.5"
          >
            {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
            <span>{saving ? 'Saving...' : 'Save Stock Inventory'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
