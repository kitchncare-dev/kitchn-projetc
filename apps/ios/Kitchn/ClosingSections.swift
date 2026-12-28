import KitchnCore
import SwiftUI

/// Fin de l'intervention, dans le suivi : prix final, avis, compte rendu.
struct ClosingSections: View {
  let closing: Closing
  let tracking: RequestTracking
  let library: MediaLibrary
  let onReview: @MainActor () -> Void

  var body: some View {
    if closing.isUnavailable {
      WarningRow(
        message:
          "Compte rendu ou prix final indisponible. Tirez l'écran vers le bas pour réessayer."
      )
    }
    if let price = closing.finalPrice { finalPrice(price) }
    if let state = closing.review { review(state) }
    if let report = closing.report {
      InterventionReportSection(
        report: report, before: tracking.photos(.before), after: tracking.photos(.after),
        library: library)
    }
  }

  private func finalPrice(_ price: FinalPrice) -> some View {
    Section {
      if let repair = price.repair { LabeledContent("Réparation TTC", value: repair) }
      LabeledContent("Déplacement", value: price.travelFee)
      LabeledContent("Total") {
        Text(price.total)
          .foregroundStyle(Color(.ink))
      }
      .fontWeight(.semibold)
    } header: {
      Text("Prix final")
    } footer: {
      if price.repair == nil { Text("Déplacement seul : aucune réparation réalisée.") }
    }
  }

  @ViewBuilder private func review(_ state: ReviewState) -> some View {
    if let review = state.review {
      ReviewSection(title: "Votre avis", review: review)
    } else if state.canReview {
      Section {
        PrimaryButton("Donner mon avis", icon: "star") { onReview() }
          .listRowInsets(EdgeInsets())
          .listRowBackground(Color.clear)
      }
    }
  }
}

/// Avis du client, vu par lui ou par le technicien.
struct ReviewSection: View {
  let title: String
  let review: ReviewState.Review

  var body: some View {
    Section {
      ReviewContent(review: review)
    } header: {
      Text(title)
    } footer: {
      Text(review.signature)
    }
  }
}

/// Notes et commentaire d'un avis.
struct ReviewContent: View {
  let review: ReviewState.Review

  var body: some View {
    StarRating(title: "Ponctualité", rating: review.punctuality)
    StarRating(title: "Efficacité et compétence", rating: review.competence)
    if let comment = review.comment { Text(comment) }
  }
}

/// Compte rendu d'une intervention, avec ses photos.
struct InterventionReportSection: View {
  let report: InterventionReport
  let before: [Media]
  let after: [Media]
  let library: MediaLibrary

  var body: some View {
    Section("Intervention") {
      VStack(alignment: .leading, spacing: 4) {
        Text(report.title)
          .fontWeight(.medium)
        if let outcome = report.outcome {
          Text(outcome)
            .font(.subheadline)
            .foregroundStyle(Color(.inkMuted))
        }
      }
      .accessibilityElement(children: .combine)
      if let workDone = report.workDone { Text(workDone) }
      if let remark = report.remark { LabeledRow(label: "Remarque", text: remark) }
      ForEach(Array(report.parts.enumerated()), id: \.offset) { _, part in
        LabeledContent {
          Text(part.count)
        } label: {
          Text(part.label)
          if let detail = part.detail { Text(detail) }
        }
      }
      photos("Avant", before)
      photos("Après", after)
    }
  }

  @ViewBuilder private func photos(_ label: String, _ media: [Media]) -> some View {
    if !media.isEmpty {
      VStack(alignment: .leading, spacing: 8) {
        Text(label)
          .font(.subheadline)
          .foregroundStyle(Color(.inkMuted))
        MediaStrip(media: media, library: library)
      }
    }
  }
}

private struct LabeledRow: View {
  let label: String
  let text: String

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(label)
        .font(.subheadline)
        .foregroundStyle(Color(.inkMuted))
      Text(text)
    }
    .accessibilityElement(children: .combine)
  }
}
