import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeFunctionData, sha256, toBytes } from 'viem'
import { ARC_TESTNET, ERC8004_ADDRESSES, IDENTITY_REGISTRY_ABI } from '@/lib/erc8004/registry'
vi.mock('@/lib/solana/esms', () => ({
  getPersonaCommitmentAddress: () => ({
    toBase58: () => '6wqg2b64StUS5nnLuq2aTa7h44z1gJXEYXoR9Yq7JrXj',
  }),
  ASOL_SOLANA_PROGRAM_ID: { toBase58: () => '5QheuqaicKvPPRFEoEXwaE5xaFp7gauvJCfsjpQv8WzD' },
}))
import { OmnichainSealPanel } from '@/components/alchemy/OmnichainSealPanel'

const agentId = 'agent-test'
const agentIdHex = sha256(toBytes(agentId))
const targetPersonaHashHex = `0x${'11'.repeat(32)}`
const epochHashHex = `0x${'22'.repeat(32)}`
const commitments = { agentIdHex, targetPersonaHashHex, epochHashHex }
const personaPda = '6wqg2b64StUS5nnLuq2aTa7h44z1gJXEYXoR9Yq7JrXj'
const programId = '5QheuqaicKvPPRFEoEXwaE5xaFp7gauvJCfsjpQv8WzD'
const solanaMeta = { program_id: programId, persona_pda: personaPda, cluster: 'devnet' }
const registry = ERC8004_ADDRESSES.arcTestnet.identity
const agentURI = `data:application/json;base64,${Buffer.from(JSON.stringify({ endpoints: { solanaPersonaPda: personaPda, personaCommitment: targetPersonaHashHex } })).toString('base64')}`
const data = encodeFunctionData({
  abi: IDENTITY_REGISTRY_ABI,
  functionName: 'register',
  args: [agentURI],
})
const evmPrep = {
  network: 'arcTestnet',
  chainId: ARC_TESTNET.id,
  chainName: ARC_TESTNET.name,
  rpcUrl: ARC_TESTNET.rpcUrl,
  explorerUrl: ARC_TESTNET.explorer,
  registry,
  agentURI,
  data,
  nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 6 },
}
const solanaPrep = { cluster: 'devnet', personaPda, programId, ...commitments }
const txHash = `0x${'a'.repeat(64)}`
const receipt = { agentId, anchoredAt: '2026-12-28T00:00:00.000Z', commitments }
const evm = {
  status: 'submitted',
  network: 'arcTestnet',
  chainId: ARC_TESTNET.id,
  registry,
  txHash,
  explorerUrl: `${ARC_TESTNET.explorer}/tx/${txHash}`,
}
const solana = {
  status: 'skipped',
  cluster: 'devnet',
  programId,
  personaPda,
  reason: 'Signer unavailable',
}
const fetchMock = vi.fn()
const requestWallet = vi.fn()
const response = (result: unknown) => Response.json({ success: true, result })
function renderPanel() {
  render(<OmnichainSealPanel agentId={agentId} agentName="Test Vessel" />)
}
function onlyEvm() {
  for (const name of [/Solana Persona PDA/, /ENS Subname/, /Walrus Memory/])
    fireEvent.click(screen.getByRole('button', { name }))
}
function walletMode() {
  fireEvent.click(screen.getByRole('button', { name: 'Sign with Wallet' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sign & Mint On-Chain' }))
}

beforeEach(() => {
  fetchMock.mockReset()
  requestWallet.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('ethereum', { request: requestWallet })
  requestWallet.mockImplementation(async ({ method }) =>
    method === 'eth_requestAccounts'
      ? ['0x1111111111111111111111111111111111111111']
      : method === 'eth_sendTransaction'
        ? txHash
        : null
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Omnichain seal response boundaries', () => {
  it('inspects a legacy partial persisted receipt and a valid ready-to-anchor fallback', async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json({ success: true, agentId, solana: solanaMeta, onchain: { evm } })
      )
      .mockResolvedValueOnce(
        Response.json({ success: true, agentId, solana: solanaMeta, onchain: null })
      )
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Inspect Seal' }))
    await waitFor(() => expect(screen.getByText('ERC-8004 submitted')).toBeVisible())
    fireEvent.click(screen.getByRole('button', { name: 'Inspect Seal' }))
    await waitFor(() => expect(screen.getByText('Ready to anchor')).toBeVisible())
    expect(screen.queryByText('ERC-8004 submitted')).toBeNull()
  })
  it.each([
    { success: 'true', agentId, solana: solanaMeta, onchain: { evm } },
    { success: true, agentId: 'other', solana: solanaMeta, onchain: { evm } },
    { success: true, agentId, solana: solanaMeta, onchain: { evm: { ...evm, status: 'unknown' } } },
    {
      success: true,
      agentId,
      solana: solanaMeta,
      onchain: { evm: { ...evm, explorerUrl: 'javascript:alert(1)' } },
    },
  ])('rejects malformed or mismatched inspections', async body => {
    fetchMock.mockResolvedValueOnce(Response.json(body))
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Inspect Seal' }))
    await waitFor(() =>
      expect(
        screen.getByText(/Invalid seal inspection response|Seal inspection.*agent/i)
      ).toBeVisible()
    )
    expect(screen.queryByText('ERC-8004 submitted')).toBeNull()
  })
  it('preserves submitted and skipped rail states and retries only incomplete rails', async () => {
    fetchMock
      .mockResolvedValueOnce(
        response({
          ...receipt,
          evm,
          solana,
          ens: { status: 'skipped' },
          walrus: { status: 'failed', reason: 'Offline' },
        })
      )
      .mockResolvedValueOnce(
        response({
          ...receipt,
          solana: { ...solana, status: 'submitted' },
          ens: { status: 'submitted' },
          walrus: { status: 'submitted', blobId: 'blob' },
        })
      )
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Anchor Vessel On-Chain' }))
    await waitFor(() =>
      expect(screen.getByText('Omnichain seal partially anchored.')).toBeVisible()
    )
    const retry = screen.getByRole('button', { name: /Retry Incomplete Rails/ })
    expect(retry).toBeEnabled()
    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByText('Solana submitted')).toBeVisible())
    expect(screen.getByText('ERC-8004 submitted')).toBeVisible()
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).targets).toEqual(['solana', 'ens', 'walrus'])
  })
  it('rejects an incomplete relay acknowledgment', async () => {
    fetchMock.mockResolvedValueOnce(response({ ...receipt, evm }))
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Anchor Vessel On-Chain' }))
    await waitFor(() =>
      expect(screen.getByText(/Anchor response missing selected rails/i)).toBeVisible()
    )
    expect(screen.queryByText('Omnichain seal anchored.')).toBeNull()
  })
  it.each([
    { ...receipt, prepared: { evm: { ...evmPrep, chainId: '5042002' }, solana: solanaPrep } },
    { ...receipt, prepared: { evm: { ...evmPrep, chainId: 1 }, solana: solanaPrep } },
    {
      ...receipt,
      prepared: {
        evm: { ...evmPrep, registry: '0x1111111111111111111111111111111111111111' },
        solana: solanaPrep,
      },
    },
    { ...receipt, prepared: { evm: { ...evmPrep, data: '0x12345678' }, solana: solanaPrep } },
    { ...receipt, prepared: { evm: evmPrep, solana: { ...solanaPrep, agentIdHex: '0x01' } } },
    { ...receipt, prepared: { evm: evmPrep } },
    { ...receipt, agentId: 'other', prepared: { evm: evmPrep, solana: solanaPrep } },
  ])('rejects unsafe prepared data before any wallet request', async result => {
    fetchMock.mockResolvedValueOnce(response(result))
    renderPanel()
    walletMode()
    await waitFor(() =>
      expect(
        screen.getByText(/Invalid wallet preparation response|Wallet preparation/i)
      ).toBeVisible()
    )
    expect(requestWallet).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('signs a valid EVM preparation and accepts a complete confirmation', async () => {
    fetchMock
      .mockResolvedValueOnce(response({ ...receipt, prepared: { evm: evmPrep } }))
      .mockResolvedValueOnce(response({ ...receipt, evm }))
    renderPanel()
    onlyEvm()
    walletMode()
    await waitFor(() =>
      expect(screen.getByText('Wallet-signed omnichain seal recorded.')).toBeVisible()
    )
    expect(requestWallet).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'eth_sendTransaction',
        params: [expect.objectContaining({ to: registry, data })],
      })
    )
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
      mode: 'confirm_wallet',
      evmTxHash: txHash,
    })
  })
  it('rejects a confirmation for a different transaction without displaying a submitted rail', async () => {
    fetchMock
      .mockResolvedValueOnce(response({ ...receipt, prepared: { evm: evmPrep } }))
      .mockResolvedValueOnce(
        response({ ...receipt, evm: { ...evm, txHash: `0x${'b'.repeat(64)}` } })
      )
    renderPanel()
    onlyEvm()
    walletMode()
    await waitFor(() =>
      expect(
        screen.getByText('Confirmation response does not match the signed transactions.')
      ).toBeVisible()
    )
    expect(screen.queryByText('ERC-8004 submitted')).toBeNull()
  })
  it('rejects a relay acknowledgment for the wrong EVM network', async () => {
    fetchMock.mockResolvedValueOnce(
      response({
        ...receipt,
        evm: { ...evm, network: 'mainnet', chainId: 1 },
        solana,
        ens: { status: 'skipped' },
        walrus: { status: 'failed' },
      })
    )
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Anchor Vessel On-Chain' }))
    await waitFor(() =>
      expect(
        screen.getByText('Anchor response does not match the selected EVM network or registry.')
      ).toBeVisible()
    )
  })

  it('rejects a malformed wallet transaction hash before confirmation', async () => {
    requestWallet.mockImplementation(async ({ method }) =>
      method === 'eth_requestAccounts'
        ? ['0x1111111111111111111111111111111111111111']
        : method === 'eth_sendTransaction'
          ? {}
          : null
    )
    fetchMock.mockResolvedValueOnce(response({ ...receipt, prepared: { evm: evmPrep } }))
    renderPanel()
    onlyEvm()
    walletMode()
    await waitFor(() =>
      expect(screen.getByText('EVM wallet returned an invalid transaction hash.')).toBeVisible()
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
