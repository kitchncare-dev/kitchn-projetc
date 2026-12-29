import KitchnCore
import SwiftUI
import UIKit

/// Recettes du technicien ou dépenses du restaurateur, mois par mois.
struct FinanceView: View {
  @State private var screen: FinanceScreen
  /// Technicien : sa part, ou ce que paie le client
  @State private var showsNet = true
  @State private var shared: SharedFile?
  /// Le fichier n'a pas pu être écrit sur l'iPhone
  @State private var isExportFailed = false

  init(session: AppSession, side: FinanceSide) {
    _screen = State(initialValue: FinanceScreen(session: session, side: side, now: .current))
  }

  private var isTechnician: Bool { screen.side == .technician }

  var body: some View {
    List {
      Section {
        monthPicker
        if isTechnician {
          Picker("Montants affichés", selection: $showsNet) {
            Text("Perçu").tag(true)
            Text("Payé par le client").tag(false)
          }
          .pickerStyle(.segmented)
        }
      }
      .listRowInsets(EdgeInsets())
      .listRowBackground(Color.clear)
      .listRowSeparator(.hidden)
      if let content = screen.content {
        if let error = screen.error { WarningRow(message: error) }
        total(content.summary)
        if let groups = content.summary.establishments, !groups.items.isEmpty {
          group("Par établissement", groups)
        }
        if let groups = content.summary.equipment, !groups.items.isEmpty {
          group("Par équipement", groups)
        }
        operations(content)
      } else if let error = screen.error {
        Section {
          Text(error)
          Button("Réessayer", systemImage: "arrow.clockwise") {
            Task { await screen.refresh() }
          }
          .frame(minHeight: 44)
        }
      } else {
        Section { ProgressView().accessibilityLabel("Chargement") }
      }
    }
    .scrollContentBackground(.hidden)
    .background(Color(.paper))
    .navigationTitle("Finances")
    .toolbar {
      ToolbarItem(placement: .primaryAction) {
        if screen.isExporting {
          ProgressView().accessibilityLabel("Export en cours")
        } else {
          Button("Exporter le mois", systemImage: "square.and.arrow.up") {
            Task { await export() }
          }
          .disabled(screen.content?.operations.isEmpty != false)
        }
      }
    }
    .sheet(item: $shared, onDismiss: SharedFile.deleteAll) { file in
      ShareSheet(url: file.url)
        .presentationDetents([.medium, .large])
    }
    .alert("L'export n'a pas pu être enregistré.", isPresented: $isExportFailed) {
      Button("OK", role: .cancel) {}
    }
    .refreshable { await screen.refresh() }
    .task(id: screen.month) { await screen.refresh() }
  }

  private func export() async {
    guard let export = await screen.export() else { return }
    do {
      shared = try SharedFile(export)
    } catch {
      isExportFailed = true
    }
  }

  private var monthPicker: some View {
    HStack {
      Button("Mois précédent", systemImage: "chevron.left") { screen.showPrevious() }
        .frame(width: 44, height: 44)
      Text(screen.month.label)
        .font(.headline)
        .frame(maxWidth: .infinity)
      Button("Mois suivant", systemImage: "chevron.right") { screen.showNext() }
        .frame(width: 44, height: 44)
        .disabled(!screen.canShowNext)
    }
    .labelStyle(.iconOnly)
    // Sans ce style, un appui sur la ligne déclenche les deux boutons
    .buttonStyle(.borderless)
  }

  @ViewBuilder private func total(_ summary: FinanceSummary) -> some View {
    let net = isTechnician && showsNet
    let title = isTechnician ? (net ? "Perçu" : "Payé par vos clients") : "Total TTC"
    Section {
      VStack(alignment: .leading, spacing: 4) {
        Text(title)
          .font(.subheadline)
          .foregroundStyle(Color(.inkMuted))
        Text(summary.total(net: net))
          .font(.title.bold())
          .monospacedDigit()
        Text(summary.comparison(net: net))
          .font(.subheadline)
          .foregroundStyle(Color(.inkMuted))
      }
      .padding(.vertical, 4)
      .accessibilityElement(children: .combine)
      ForEach(summary.natures(net: net), id: \.label) { nature in
        LabeledContent(nature.label, value: nature.amount)
      }
    }
    .monospacedDigit()
    // À part : ces montants sont déjà compris dans la répartition
    if let taxes = summary.repairTaxes {
      Section("Dont réparations") {
        LabeledContent("Hors taxes", value: taxes.subtotal)
        LabeledContent("TVA", value: taxes.vat)
      }
      .monospacedDigit()
    }
  }

  private func group(_ title: String, _ groups: FinanceSummary.Groups) -> some View {
    Section(title) {
      ForEach(groups.items) { FinanceRow(title: $0.name, detail: $0.summary, amount: $0.total) }
      if let remainder = groups.remainder {
        LabeledContent(remainder.label, value: remainder.total)
          .monospacedDigit()
      }
    }
  }

  private func operations(_ content: FinanceScreen.Content) -> some View {
    Section {
      if content.operations.isEmpty {
        Text(isTechnician ? "Aucune recette ce mois-ci." : "Aucune dépense ce mois-ci.")
          .foregroundStyle(Color(.inkMuted))
      }
      ForEach(content.operations) {
        FinanceRow(
          title: $0.equipmentName, detail: $0.summary,
          amount: $0.amount(net: isTechnician && showsNet))
      }
      if content.hasMore {
        ProgressView()
          .accessibilityLabel("Chargement de la suite")
          .frame(maxWidth: .infinity)
          .task(id: content.operations.count) { await screen.loadMore() }
      }
    } header: {
      Text("Opérations")
    } footer: {
      if !content.operations.isEmpty {
        Text("Déplacements dus et devis acceptés, pas encore prélevés.")
      }
    }
  }
}

private struct FinanceRow: View {
  let title: String
  let detail: String
  let amount: String

  var body: some View {
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 2) {
        Text(title)
        Text(detail)
          .font(.subheadline)
          .foregroundStyle(Color(.inkMuted))
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      Text(amount)
        .fontWeight(.medium)
        .monospacedDigit()
    }
    .accessibilityElement(children: .combine)
  }
}

/// Export écrit le temps du partage, protégé quand l'iPhone est verrouillé.
private struct SharedFile: Identifiable {
  private static let folder = URL.temporaryDirectory.appending(path: "exports")
  let url: URL
  var id: URL { url }

  init(_ export: FinanceExport) throws {
    let folder = Self.folder
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    url = folder.appending(path: export.name)
    try export.data.write(to: url, options: .completeFileProtection)
  }

  static func deleteAll() {
    try? FileManager.default.removeItem(at: folder)
  }
}

private struct ShareSheet: UIViewControllerRepresentable {
  let url: URL

  func makeUIViewController(context: Context) -> UIActivityViewController {
    UIActivityViewController(activityItems: [url], applicationActivities: nil)
  }

  func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
