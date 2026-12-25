import SwiftUI

extension View {
    /// Holds `isOnTop` true while Mouvements or À pointer shows above the Accueil.
    func marksHomeList(_ isOnTop: Binding<Bool>) -> some View {
        onAppear { isOnTop.wrappedValue = true }
            .onDisappear { isOnTop.wrappedValue = false }
    }
}
