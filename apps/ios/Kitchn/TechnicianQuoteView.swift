import KitchnCore
import SwiftUI

/// Devis envoyé, relu par le technicien. Présenté en feuille au-dessus de la mission.
struct TechnicianQuoteView: View {
  let quote: Quote
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Screen {
        Section {
          VStack(alignment: .leading, spacing: 8) {
            Text(quote.technicianTitle)
              .font(.pageTitle)
              .accessibilityAddTraits(.isHeader)
            if let slot = quote.slot {
              Label(slot, systemImage: "clock")
                .font(.emphasis)
            }
            if let explanation = quote.technicianExplanation {
              Text(explanation)
                .foregroundStyle(Color(.inkMuted))
            }
          }
          .bare()
        }
        QuotePrices(quote: quote)
        if !quote.proposedSlots.isEmpty {
          Section("Vos créneaux") {
            ForEach(quote.proposedSlots) { Text($0.label) }
          }
        }
        if let note = quote.note {
          Section("Votre message") { Text(note) }
        }
      }
      .background(Color(.paper))
      .navigationTitle("Devis")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Fermer") { dismiss() }
        }
      }
    }
  }
}
