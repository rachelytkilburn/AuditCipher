import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface AuditData {
  id: number;
  name: string;
  businessId: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  timestamp: number;
  creator: string;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [audits, setAudits] = useState<AuditData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingAudit, setCreatingAudit] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newAuditData, setNewAuditData] = useState({ name: "", description: "", value: "", publicValue2: "" });
  const [selectedAudit, setSelectedAudit] = useState<AuditData | null>(null);
  const [decryptedData, setDecryptedData] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterVerified, setFilterVerified] = useState(false);
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [stats, setStats] = useState({ total: 0, verified: 0, averageValue: 0 });
  const [chartData, setChartData] = useState<number[]>([]);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      if (isInitialized) {
        return;
      }
      if (fhevmInitializing) {
        return;
      }
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setAudits([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const auditsList: AuditData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          auditsList.push({
            id: parseInt(businessId.replace('audit-', '')) || Date.now(),
            name: businessData.name,
            businessId: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setAudits(auditsList);
      const verifiedCount = auditsList.filter(a => a.isVerified).length;
      const totalValue = auditsList.reduce((sum, a) => sum + a.publicValue1, 0);
      setStats({ 
        total: auditsList.length, 
        verified: verifiedCount, 
        averageValue: auditsList.length > 0 ? totalValue / auditsList.length : 0 
      });
      const chartValues = auditsList.map(a => a.publicValue1).slice(0, 10);
      setChartData(chartValues);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setAudits([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createAudit = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingAudit(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating audit with FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      const value = parseInt(newAuditData.value) || 0;
      const businessId = `audit-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, value);
      const tx = await contract.createBusinessData(
        businessId,
        newAuditData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newAuditData.publicValue2) || 0,
        0,
        newAuditData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      setUserHistory(prev => [`Created audit: ${newAuditData.name}`, ...prev.slice(0, 9)]);
      setTransactionStatus({ visible: true, status: "success", message: "Audit created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewAuditData({ name: "", description: "", value: "", publicValue2: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingAudit(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setUserHistory(prev => [`Decrypted audit: ${businessId}`, ...prev.slice(0, 9)]);
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleIsAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (error) {
      console.error(error);
    }
  };

  const filteredAudits = audits.filter(audit => {
    const matchesSearch = audit.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                         audit.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = !filterVerified || audit.isVerified;
    return matchesSearch && matchesFilter;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading encrypted audit system...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Cipher DAO Audit</h1>
        </div>
        <div className="header-actions">
          <button onClick={handleIsAvailable} className="check-btn">Check Contract</button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing..." : ""}
          >
            + New Audit
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to initialize FHE SDK
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Connection Required</h3>
              <p>To perform this action, you need to connect your wallet.</p>
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      <div className="main-content-container">
        <div className="dashboard-section">
          <h2>Audit Statistics</h2>
          <div className="dashboard-panels">
            <div className="panel neon-panel">
              <h3>Total Audits</h3>
              <div className="stat-value">{stats.total}</div>
              <div className="stat-trend">Encrypted Data</div>
            </div>
            <div className="panel neon-panel">
              <h3>Verified</h3>
              <div className="stat-value">{stats.verified}/{stats.total}</div>
              <div className="stat-trend">On-chain Verified</div>
            </div>
            <div className="panel neon-panel">
              <h3>Avg Value</h3>
              <div className="stat-value">{stats.averageValue.toFixed(1)}</div>
              <div className="stat-trend">FHE Protected</div>
            </div>
          </div>
          <div className="panel neon-panel full-width">
            <h3>FHE Encryption Flow</h3>
            <div className="fhe-flow">
              <div className="flow-step">
                <div className="step-icon">1</div>
                <div className="step-content">
                  <h4>Encrypt Integer</h4>
                  <p>Data encrypted with Zama FHE</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">2</div>
                <div className="step-content">
                  <h4>Store On-chain</h4>
                  <p>Encrypted data stored on-chain</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">3</div>
                <div className="step-content">
                  <h4>Offline Decrypt</h4>
                  <p>Client performs offline decryption</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">4</div>
                <div className="step-content">
                  <h4>On-chain Verify</h4>
                  <p>Proof submitted for verification</p>
                </div>
              </div>
            </div>
          </div>
          <div className="panel neon-panel full-width">
            <h3>Value Distribution</h3>
            <div className="chart-container">
              {chartData.map((value, index) => (
                <div key={index} className="chart-bar" style={{ height: `${value * 5}px` }}>
                  <div className="chart-bar-value">{value}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="audits-section">
          <div className="section-header">
            <h2>Audit List</h2>
            <div className="header-actions">
              <input 
                type="text" 
                placeholder="Search audits..." 
                className="search-input"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <label className="filter-checkbox">
                <input 
                  type="checkbox" 
                  checked={filterVerified}
                  onChange={(e) => setFilterVerified(e.target.checked)}
                />
                Verified Only
              </label>
              <button 
                onClick={loadData} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          {!isConnected && (
            <div className="view-only-notice">
              <div className="notice-icon">👀</div>
              <div className="notice-content">
                <h4>View Only Mode</h4>
                <p>Connect wallet to enable FHE operations.</p>
              </div>
            </div>
          )}
          <div className="audits-list">
            {filteredAudits.length === 0 ? (
              <div className="no-audits">
                <p>No audits found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing..." : ""}
                >
                  {!isConnected ? "Connect Wallet to Create" : "Create First Audit"}
                </button>
              </div>
            ) : filteredAudits.map((audit, index) => (
              <div 
                className={`audit-item ${selectedAudit?.id === audit.id ? "selected" : ""} ${audit.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedAudit(audit)}
              >
                <div className="audit-title">{audit.name}</div>
                <div className="audit-meta">
                  <span>Public Value: {audit.publicValue1}</span>
                  <span>Created: {new Date(audit.timestamp * 1000).toLocaleDateString()}</span>
                </div>
                <div className="audit-status">
                  Status: {audit.isVerified ? "✅ Verified" : "🔓 Ready for Verification"}
                  {audit.isVerified && audit.decryptedValue && (
                    <span className="verified-amount">Value: {audit.decryptedValue}</span>
                  )}
                </div>
                <div className="audit-creator">Creator: {audit.creator.substring(0, 6)}...{audit.creator.substring(38)}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="history-section">
          <h3>User History</h3>
          <div className="history-list">
            {userHistory.length === 0 ? (
              <p className="no-history">No history yet</p>
            ) : (
              userHistory.map((item, index) => (
                <div key={index} className="history-item">{item}</div>
              ))
            )}
          </div>
        </div>
      </div>
      {showCreateModal && (
        <ModalCreateAudit 
          onSubmit={createAudit} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingAudit} 
          auditData={newAuditData} 
          setAuditData={setNewAuditData}
          isEncrypting={isEncrypting}
        />
      )}
      {selectedAudit && (
        <AuditDetailModal 
          audit={selectedAudit} 
          onClose={() => { 
            setSelectedAudit(null); 
            setDecryptedData(null); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedAudit.businessId)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateAudit: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  auditData: any;
  setAuditData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, auditData, setAuditData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'value' || name === 'publicValue2') {
      const intValue = value.replace(/[^\d]/g, '');
      setAuditData({ ...auditData, [name]: intValue });
    } else {
      setAuditData({ ...auditData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-audit-modal">
        <div className="modal-header">
          <h2>New Audit Data</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Value will be encrypted with FHE (Integer only)</p>
          </div>
          <div className="form-group">
            <label>Audit Name *</label>
            <input 
              type="text" 
              name="name" 
              value={auditData.name} 
              onChange={handleChange} 
              placeholder="Enter audit name..." 
            />
          </div>
          <div className="form-group">
            <label>Encrypted Value (Integer only) *</label>
            <input 
              type="number" 
              name="value" 
              value={auditData.value} 
              onChange={handleChange} 
              placeholder="Enter value..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          <div className="form-group">
            <label>Public Value *</label>
            <input 
              type="number" 
              min="0" 
              name="publicValue2" 
              value={auditData.publicValue2} 
              onChange={handleChange} 
              placeholder="Enter public value..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          <div className="form-group">
            <label>Description *</label>
            <textarea 
              name="description" 
              value={auditData.description} 
              onChange={handleChange} 
              placeholder="Enter description..." 
            />
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !auditData.name || !auditData.value || !auditData.publicValue2 || !auditData.description} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Audit"}
          </button>
        </div>
      </div>
    </div>
  );
};

const AuditDetailModal: React.FC<{
  audit: AuditData;
  onClose: () => void;
  decryptedData: number | null;
  setDecryptedData: (value: number | null) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ audit, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    if (!isFhevmInitialized) {
      return;
    }
    if (decryptedData !== null) { 
      setDecryptedData(null); 
      return; 
    }
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData(decrypted);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="audit-detail-modal">
        <div className="modal-header">
          <h2>Audit Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="audit-info">
            <div className="info-item">
              <span>Audit Name:</span>
              <strong>{audit.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{audit.creator.substring(0, 6)}...{audit.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date Created:</span>
              <strong>{new Date(audit.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Public Value:</span>
              <strong>{audit.publicValue1}</strong>
            </div>
          </div>
          <div className="data-section">
            <h3>Encrypted Data</h3>
            <div className="data-row">
              <div className="data-label">Encrypted Value:</div>
              <div className="data-value">
                {audit.isVerified && audit.decryptedValue ? 
                  `${audit.decryptedValue} (Verified)` : 
                  decryptedData !== null ? 
                  `${decryptedData} (Decrypted)` : 
                  "🔒 Encrypted Integer"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing..."
                >
                  ⏳ Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(audit.isVerified || decryptedData !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Verifying..."
                  ) : audit.isVerified ? (
                    "✅ Verified"
                  ) : decryptedData !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Verify Decryption"
                  )}
                </button>
              )}
            </div>
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Decryption</strong>
                <p>Data is encrypted on-chain. Click to verify decryption.</p>
                {!isConnected && (
                  <p className="fhe-warning">⚠️ Wallet connection required</p>
                )}
              </div>
            </div>
          </div>
          {(audit.isVerified || decryptedData !== null) && (
            <div className="analysis-section">
              <h3>Audit Analysis</h3>
              <div className="decrypted-values">
                <div className="value-item">
                  <span>Decrypted Value:</span>
                  <strong>
                    {audit.isVerified ? 
                      `${audit.decryptedValue} (On-chain Verified)` : 
                      `${decryptedData} (Local Decryption)`
                    }
                  </strong>
                  <span className={`data-badge ${audit.isVerified ? 'verified' : 'local'}`}>
                    {audit.isVerified ? 'Verified' : 'Local'}
                  </span>
                </div>
                <div className="value-item">
                  <span>Public Value:</span>
                  <strong>{audit.publicValue1}</strong>
                  <span className="data-badge public">Public</span>
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!audit.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;